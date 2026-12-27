import test from "node:test";
import assert from "node:assert/strict";
import { Queue } from "./worker.js";
import { crypt, random, derive, limit } from "./public/crypto.js";
test("password, position and damage checks", async () => {
  const secret = random(),
    key = await derive(secret, "pass"),
    bad = await derive(secret, "oops");
  const bytes = new Uint8Array([7, 9, 11]);
  const encrypted = await crypt("encrypt", key, 1, 3, bytes);
  assert.deepEqual(
    new Uint8Array(await crypt("decrypt", key, 1, 3, encrypted)),
    bytes,
  );
  await assert.rejects(crypt("decrypt", bad, 1, 3, encrypted));
  await assert.rejects(crypt("decrypt", key, 2, 3, encrypted));
  new Uint8Array(encrypted)[0] ^= 1;
  await assert.rejects(crypt("decrypt", key, 1, 3, encrypted));
});
test("capacity, signing, concurrent claims, deletion and expiry", async () => {
  const rows = new Map(),
    deleted = [];
  const q = new Queue(
    {
      storage: {
        list: () => rows,
        put: (k, v) => rows.set(k, v),
        delete: (k) => rows.delete(k),
        getAlarm: () => 0,
        setAlarm: () => {},
      },
    },
    {
      FILES: {
        createMultipartUpload: () => ({ uploadId: "opaque" }),
        delete: (k) => deleted.push(k),
      },
      R2_ACCOUNT: "test",
      R2_KEY: "test",
      R2_SECRET: "test",
    },
  );
  const call = async (b) => (await q.serial(() => q.run(b))).json();
  const join = (size) => ({
    action: "join",
    size,
    key: random(),
    proof: random(),
    meta: random(),
  });
  const a = join(limit),
    b = join(10);
  assert.equal((await call(a)).free, 0);
  assert.equal((await call(b)).position, 1);
  await call({ action: "cancel", key: a.key });
  const { url } = await call({ action: "sign", key: b.key, n: 1 });
  assert.equal(
    new URL(url).searchParams.get("X-Amz-SignedHeaders"),
    "content-length;host",
  );
  const r = [...rows.values()][0];
  r.state = "ready";
  delete r.uploadId;
  const data = { action: "claim", id: r.id, proof: b.proof, claim: random() };
  const claims = await Promise.allSettled([
    call(data),
    call({ ...data, claim: random() }),
  ]);
  assert.equal(claims.filter((c) => c.status === "fulfilled").length, 1);
  await call({ ...data, action: "ack" });
  assert.ok(deleted.includes(r.id));
  await assert.rejects(call(data));
  await call(join(1));
  for (const v of rows.values()) v.until = 1;
  assert.equal((await call({ action: "status" })).free, limit);
});
