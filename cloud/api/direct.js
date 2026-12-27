import { neon } from "@neondatabase/serverless";
import { createHash } from "node:crypto";
const db = neon(process.env.DATABASE_URL);
const hash = (s) => createHash("sha256").update(s).digest("hex");
export default async function direct(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const fail = (code, error) => res.status(code).json({ error });
  try {
    if (
      req.method === "GET" &&
      req.headers["user-agent"] === "vercel-cron/1.0"
    ) {
      await db`delete from direct_rooms where expires<=now()`;
      return res.json({ ok: true });
    }
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers.origin !== "https://" + req.headers.host
    )
      return fail(403, "Invalid origin.");
    const { action, id, key, box } = req.body || {};
    const valid = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
    if (
      !valid(id) ||
      (["create", "poll", "close"].includes(action) && !valid(key))
    )
      return fail(400, "Invalid session.");
    if (
      ["create", "answer"].includes(action) &&
      (typeof box !== "string" || !/^[A-Za-z0-9_-]{40,32000}$/.test(box))
    )
      return fail(400, "Invalid connection data.");
    let row;
    switch (action) {
      case "create": {
        const client = hash(
          req.headers["x-vercel-forwarded-for"] || req.socket.remoteAddress,
        );
        await db`delete from direct_rooms where expires<=now()`;
        const created =
          await db`insert into direct_rooms(id,owner,client,offer) select ${id},${hash(key)},${client},${box} where (select count(*) from direct_rooms where client=${client})<12 and (select count(*) from direct_rooms)<2000 on conflict do nothing returning expires`;
        if (!created.length)
          return fail(
            429,
            "Too many open links. Close one or retry in 15 minutes.",
          );
        row = created[0];
        break;
      }
      case "offer":
        [row] =
          await db`select offer as box from direct_rooms where id=${id} and expires>now() and answer is null`;
        break;
      case "answer":
        [row] =
          await db`update direct_rooms set answer=${box} where id=${id} and expires>now() and answer is null returning true as accepted`;
        break;
      case "poll":
        [row] =
          await db`select answer as box from direct_rooms where id=${id} and owner=${hash(key)} and expires>now()`;
        break;
      case "close":
        await db`delete from direct_rooms where id=${id} and owner=${hash(key)}`;
        row = { closed: true };
        break;
      default:
        return fail(400, "Invalid action.");
    }
    return row
      ? res.json(row)
      : fail(
          410,
          "This link is in use, closed or expired. Ask for a fresh link.",
        );
  } catch {
    return fail(503, "Connection service unavailable. Please retry.");
  }
}
