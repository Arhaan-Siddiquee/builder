export const capacity = 900000000,
  limit = 500000000,
  minute = 60000,
  day = 1440 * minute;
export function schedule(rows, now) {
  let free = capacity,
    position = 0,
    blocked = false;
  for (const r of rows) {
    if (r.state !== "waiting") free -= r.size;
  }
  for (const r of rows) {
    if (r.state !== "waiting") continue;
    if (!blocked && r.size <= free) {
      r.state = "reserved";
      r.until = now + 20 * minute;
      free -= r.size;
      delete r.position;
    } else {
      blocked = true;
      r.position = ++position;
    }
  }
  return free;
}
