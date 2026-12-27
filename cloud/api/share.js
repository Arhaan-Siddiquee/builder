import { get, head, del, BlobNotFoundError } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { randomBytes, createHmac, timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { schedule, capacity, limit, minute, day } from "../queue.js";
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
const access = "private";
const digest = (s) =>
  createHmac("sha256", process.env.BLOB_READ_WRITE_TOKEN)
    .update(s)
    .digest("hex");
const id = () => randomBytes(18).toString("hex");
const hash = async (p, s) =>
  (await promisify(scrypt)(p, s, 32)).toString("hex");
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
async function read() {
  const [record] =
    await sql`SELECT entries as rows, version FROM transfers WHERE id=1`;
  return record;
}
async function update(fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { rows, version } = await read();
    const before = JSON.stringify(rows),
      now = Date.now();
    const expired = rows.filter((r) => r.until <= now && r.state !== "waiting");

    const live = rows.filter((r) => r.until > now);
    const ticket = await fn(live, now);
    const free = schedule(live, now);
    const data = JSON.stringify(live);
    if (data !== before) {
      const written =
        await sql`UPDATE transfers SET version=version+1, entries=${data}::jsonb WHERE id=1 AND version=${version} RETURNING version`;
      if (!written.length) {
        await new Promise((r) => setTimeout(r, 30 + Math.random() * 120));
        continue;
      }
      if (expired.length)
        await del(expired.map((r) => r.path)).catch(() =>
          console.warn("TTL cleanup pending"),
        );
    }
    return {
      ticket,
      free,
      capacity,
      waiting: live.filter((r) => r.state === "waiting").length,
      next:
        Math.min(
          ...live.filter((r) => r.state !== "waiting").map((r) => r.until),
        ) || null,
    };
  }
  fail(409, "Busy queue. Please retry.");
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  try {
    if (req.method === "GET" && req.headers["user-agent"] === "vercel-cron/1.0")
      return res.json(await update(() => undefined));
    if (
      req.method !== "POST" ||
      !req.headers["content-type"]?.startsWith("application/json")
    )
      fail(405, "Use JSON POST");
    if (
      req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host
    )
      fail(403, "Invalid origin");
    const { action, key, name, size, password = "", code } = req.body;
    if (typeof password !== "string" || password.length > 128)
      fail(400, "Invalid password");
    if (action === "info" || action === "download") {
      const r = (await read()).rows.find(
        (x) => x.state === "ready" && x.code === code && x.until > Date.now(),
      );
      if (!r) fail(404, "This link expired or is unavailable.");
      if (action === "info")
        return res.json({
          name: r.name,
          size: r.size,
          until: r.until,
          locked: !!r.lock,
        });
      if (
        r.lock &&
        !timingSafeEqual(
          Buffer.from(r.lock),
          Buffer.from(await hash(password, r.code)),
        )
      )
        fail(403, "Incorrect password.");
      const file = await get(r.path, { access, useCache: false });
      if (!file) fail(404, "File unavailable.");
      res.setHeader(
        "Content-Disposition",
        "attachment; filename*=UTF-8''" +
          encodeURIComponent(r.name).replace(
            /['()*]/g,
            (c) => "%" + c.charCodeAt(0).toString(16),
          ),
      );
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Length", r.size);
      return await pipeline(Readable.fromWeb(file.stream), res);
    }
    if (
      action !== "status" &&
      (typeof key !== "string" || !/^[a-f0-9]{48}$/.test(key))
    )
      fail(400, "Invalid ticket");
    if (!["status", "join", "poll", "finish", "cancel"].includes(action))
      fail(400, "Invalid operation");
    const owner = action === "status" ? null : digest(key);
    const client = digest(
      req.headers["x-vercel-forwarded-for"] ||
        req.socket.remoteAddress ||
        "local",
    );
    const result = await update(async (rows, now) => {
      if (action === "status") return;
      let r = rows.find((t) => t.owner === owner);
      if (action === "join" && !r) {
        if (
          !Number.isSafeInteger(size) ||
          size <= 0 ||
          size > limit ||
          typeof name !== "string" ||
          !name.trim() ||
          name.length > 240
        )
          fail(
            400,
            "Choose a non-empty file up to 500 MB with a shorter name.",
          );
        if (
          rows.length >= 300 ||
          rows.filter((t) => t.client === client).length >= 12
        )
          fail(429, "Transfer limit reached. Try later.");
        const code = id();
        r = {
          owner,
          code,
          client,
          name: name.replace(/[\x00-\x1f\x7f/\\]/g, "_"),
          size,
          path: "files/" + id(),
          lock: password ? await hash(password, code) : null,
          state: "waiting",
          until: now + 6 * minute,
        };
        rows.push(r);
      }
      if (!r) fail(410, "Reservation expired. Select the file again.");
      if (action === "cancel") {
        if (r.state === "ready") fail(409, "Already shared");
        if (r.state === "reserved") r.discard = true;
        rows.splice(rows.indexOf(r), 1);
        return r;
      }
      if (
        action === "poll" &&
        r.state === "waiting" &&
        r.until < now + 3 * minute
      )
        r.until = now + 6 * minute;
      if (action === "finish" && r.state === "reserved") {
        const file = await head(r.path);
        if (file.size !== r.size) fail(400, "Incomplete file");
        r.state = "ready";
        r.until = Math.min(now + day, file.uploadedAt.getTime() + day);
      }
      return r;
    });
    const { ticket, ...status } = result;
    if (action === "cancel") {
      if (ticket?.discard)
        await del(ticket.path).catch(() => console.warn("TTL cleanup pending"));
      return res.json(status);
    }
    if (ticket) {
      const { state, position, until, path, code, size } = ticket;
      Object.assign(status, { state, position, until });
      if (state === "ready") status.code = code;
      if (state === "reserved") {
        status.path = path;
        status.token = await generateClientTokenFromReadWriteToken({
          pathname: path,
          maximumSizeInBytes: size,
          addRandomSuffix: false,
          allowOverwrite: false,
          validUntil: until,
          ttlDays: 1,
          allowedContentTypes: ["application/octet-stream"],
        });
      }
    }
    return res.json(status);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (e instanceof BlobNotFoundError)
      return res.status(404).json({ error: "Upload not found." });
    if (!e.status)
      console.error(e.name, e.message?.split("?")[0].slice(0, 160));
    return res
      .status(e.status || 503)
      .json({
        error: e.status ? e.message : "Storage unavailable. Try again shortly.",
      });
  }
}
