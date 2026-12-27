import { test } from "node:test";
import assert from "node:assert/strict";
import { schedule } from "../queue.js";
test("shared capacity and first-in first-out", () => {
  const rows = [300, 400, 300, 100].map((n) => ({
    state: "waiting",
    size: n * 1e6,
  }));
  assert.equal(schedule(rows, 1000), 200e6);
  assert.deepEqual(
    rows.map((r) => r.position),
    [undefined, undefined, 1, 2],
  );
  rows.shift();
  assert.equal(schedule(rows, 2000), 100e6);
  assert.ok(rows.every((r) => r.state === "reserved"));
});
test("exact fit and queue cancellation", () => {
  const rows = [500, 400, 20, 10].map((n) => ({
    state: "waiting",
    size: n * 1e6,
  }));
  assert.equal(schedule(rows, 0), 0);
  rows.splice(2, 1);
  schedule(rows, 1000);
  assert.equal(rows[2].position, 1);
});
