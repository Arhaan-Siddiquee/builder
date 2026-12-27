import { get, del, BlobNotFoundError } from "@vercel/blob";

import { timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
const access = "private";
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
async function cleanup() {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { rows, version } = await read();
    const before = JSON.stringify(rows),
      now = Date.now();
    const expired = rows.filter((r) => r.until <= now && r.state !== "waiting");

    const live = rows.filter((r) => r.until > now);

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
    return { cleaned: expired.length };
  }
  fail(409, "Retry cleanup.");
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  try {
    if (req.method === "GET" && req.headers["user-agent"] === "vercel-cron/1.0")
      return res.json(await cleanup());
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
    const { action, password = "", code } = req.body;
    if (!["info", "download"].includes(action))
      return res
        .status(410)
        .json({
          error: "Cloud uploads retired. Create a direct link instead.",
        });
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
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (e instanceof BlobNotFoundError)
      return res.status(404).json({ error: "Upload not found." });
    if (!e.status)
      console.error(e.name, e.message?.split("?")[0].slice(0, 160));
    return res.status(e.status || 503).json({
      error: e.status ? e.message : "Storage unavailable. Try again shortly.",
    });
  }
}
