import { AwsV4Signer } from "aws4fetch";
import { random, chunk, limit } from "./public/crypto.js";
const hour = 3600000,
  valid = (s) => typeof s === "string" && /^[\w-]{43}$/.test(s);
const check = (ok, status = 400) => {
  if (!ok) throw new Response("Unavailable", { status });
};
const json = (data) =>
  Response.json(data, { headers: { "Cache-Control": "no-store" } });
const bytes = (size, n) => Math.min(chunk, size - (n - 1) * chunk) + 16;
const digest = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  ).join(".");
export default {
  async fetch(req, env) {
    try {
      const u = new URL(req.url);
      check(
        req.method === "POST" && req.headers.get("origin") === u.origin,
        403,
      );
      const length = Number(req.headers.get("content-length"));
      const part = u.pathname === "/api/part";
      check(length > 0 && length <= (part ? chunk + 16 : 180000), 413);
      check(part || req.headers.get("content-type") === "application/json");
      const body = part
        ? {
            action: "upload",
            key: req.headers.get("x-ticket"),
            n: Number(req.headers.get("x-index")),
            length,
          }
        : await req.json();
      check(part || body.action !== "upload");
      const instance = env.QUEUE.get(env.QUEUE.idFromName("global"));
      const result = await instance.fetch("https://queue/", {
        method: "POST",
        body: JSON.stringify({
          ...body,
          ip: await digest(req.headers.get("CF-Connecting-IP") || "local"),
        }),
      });
      if (!result.ok || (!part && body.action !== "read")) return result;
      const { id, uploadId, offset, len } = await result.json();
      if (part) {
        const upload = env.FILES.resumeMultipartUpload(id, uploadId);
        return json(await upload.uploadPart(body.n, req.body));
      }
      const obj = await env.FILES.get(id, { range: { offset, length: len } });
      check(obj, 410);
      return new Response(obj.body, {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/octet-stream",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (e) {
      return e instanceof Response
        ? e
        : new Response("Transfer unavailable", { status: 503 });
    }
  },
};
export class Queue {
  constructor(state, env) {
    this.db = state.storage;
    this.env = env;
    this.tail = Promise.resolve();
  }
  serial(fn) {
    const p = this.tail.then(fn);
    this.tail = p.catch(() => {});
    return p;
  }
  alarm() {
    return this.serial(() => this.run({ action: "status" }));
  }
  async fetch(req) {
    try {
      const b = await req.json();
      return await this.serial(() => this.run(b));
    } catch (e) {
      return e instanceof Response
        ? e
        : new Response("Storage unavailable", { status: 503 });
    }
  }
  async remove(r) {
    const bucket = this.env.FILES;
    if (r.uploadId) {
      try {
        await bucket.resumeMultipartUpload(r.id, r.uploadId).abort();
      } catch (e) {
        if (!/NoSuchUpload|does not exist|10024/i.test(e.message)) throw e;
      }
    }
    if (r.state !== "waiting") await bucket.delete(r.id);
    await this.db.delete(r.id);
  }
  async run(b) {
    const { action, key, size, ip, n } = b,
      now = Date.now();
    const rows = [...(await this.db.list()).values()].sort(
      (a, b) => a.created - b.created,
    );
    const live = [];
    for (const r of rows) {
      if (r.until <= now) await this.remove(r);
      else live.push(r);
    }
    const save = (r) => this.db.put(r.id, r);
    let row = valid(key) ? live.find((r) => r.key === key) : null;
    if (action === "join" && !row) {
      check(
        valid(key) &&
          valid(b.proof) &&
          Number.isSafeInteger(size) &&
          size > 0 &&
          size <= limit,
      );
      check(typeof b.meta === "string" && /^[\w-]{24,2048}$/.test(b.meta));
      check(
        live.length < 150 && live.filter((r) => r.ip === ip).length < 8,
        429,
      );
      row = {
        key,
        ip,
        size,
        created: now,
        id: random(),
        proof: b.proof,
        meta: b.meta,
        locked: !!b.locked,
        state: "waiting",
        until: now + 300000,
      };
      live.push(row);
      await this.db.setAlarm(now + 60000);
      await save(row);
    }
    if (["cancel", "ack"].includes(action)) {
      const r =
        action === "cancel"
          ? row
          : live.find(
              (x) => x.id === b.id && x.claim === b.claim && valid(b.claim),
            );
      check(
        r && (action === "ack" || ["waiting", "reserved"].includes(r.state)),
        410,
      );
      await this.remove(r);
      live.splice(live.indexOf(r), 1);
      row = null;
    }
    let free =
        limit -
        live.reduce((s, r) => s + (r.state === "waiting" ? 0 : r.size), 0),
      waiting = 0,
      position;
    for (const r of live) {
      if (r.state !== "waiting") continue;
      if (!waiting && r.size <= free) {
        r.state = "reserved";
        r.until = now + 4 * hour;
        free -= r.size;
        await save(r);
      } else {
        waiting++;
        if (r === row) {
          position = waiting;
          r.until = now + 300000;
          await save(r);
        }
      }
    }
    if (live.length) {
      const next = Math.min(...live.map((r) => r.until));
      if ((await this.db.getAlarm()) !== next) await this.db.setAlarm(next);
    }
    const stats = {
      capacity: limit,
      waiting,
      free,
      next: live.length ? Math.min(...live.map((r) => r.until)) : null,
    };
    if (["status", "cancel", "ack"].includes(action)) return json(stats);
    if (["info", "claim", "read"].includes(action)) {
      const r = live.find((x) => x.id === b.id && x.state === "ready");
      check(r && (!r.claim || r.claim === b.claim), 410);
      if (action === "info")
        return json({
          size: r.size,
          locked: r.locked,
          meta: r.meta,
          until: r.until,
        });
      check(valid(b.claim), 403);
      if (action === "claim") {
        check(r.proof === b.proof, 403);
        r.claim = b.claim;
        r.until = Math.min(r.until, now + 4 * hour);
        await save(r);
        await this.db.setAlarm(Math.min(stats.next, r.until));
        return json({ ok: true });
      }
      check(r.claim === b.claim, 403);
      check(Number.isInteger(n) && n >= 1 && n <= Math.ceil(r.size / chunk));
      return json({
        id: r.id,
        offset: (n - 1) * (chunk + 16),
        len: bytes(r.size, n),
      });
    }
    check(row, 410);
    if (
      action === "join" ||
      action === "poll" ||
      (action === "finish" && row.state === "ready")
    )
      return json({
        ...stats,
        state: row.state,
        position,
        until: row.until,
        id: row.state === "ready" ? row.id : undefined,
      });
    check(row.state === "reserved", 409);
    const bucket = this.env.FILES;
    const count = Math.ceil(row.size / chunk);
    if (action === "finish") {
      check(
        row.uploadId &&
          Array.isArray(b.parts) &&
          b.parts.length === count &&
          b.parts.every((x) => typeof x === "string" && x.length <= 256),
      );
      const existing = await bucket.head(row.id);
      const object =
        existing ||
        (await bucket
          .resumeMultipartUpload(row.id, row.uploadId)
          .complete(b.parts.map((etag, i) => ({ partNumber: i + 1, etag }))));
      check(object.size === row.size + 16 * count, 409);
      row.state = "ready";
      row.until = now + 24 * hour;
      delete row.uploadId;
      await save(row);
      return json({ ...stats, id: row.id, until: row.until });
    }
    check(Number.isInteger(n) && n >= 1 && n <= count);
    const len = bytes(row.size, n);
    if (action === "upload") {
      check(!this.env.R2_ACCOUNT && row.uploadId && len === b.length, 403);
      return json({ id: row.id, uploadId: row.uploadId });
    }
    check(action === "sign");
    if (!row.uploadId) {
      row.uploadId = (await bucket.createMultipartUpload(row.id)).uploadId;
      await save(row);
    }
    if (!this.env.R2_ACCOUNT) return json({ local: true });
    const url = new URL(
      "https://" +
        this.env.R2_ACCOUNT +
        ".r2.cloudflarestorage.com/dropwire-private/" +
        row.id,
    );
    url.search = new URLSearchParams({
      partNumber: String(n),
      uploadId: row.uploadId,
      "X-Amz-Expires": "300",
    });
    const signed = await new AwsV4Signer({
      url,
      service: "s3",
      region: "auto",
      method: "PUT",
      accessKeyId: this.env.R2_KEY,
      secretAccessKey: this.env.R2_SECRET,
      headers: { "content-length": String(len) },
      allHeaders: true,
      signQuery: true,
    }).sign();
    return json({ url: String(signed.url) });
  }
}
