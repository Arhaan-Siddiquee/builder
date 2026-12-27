import { folder } from "./folder.js";
const $ = (id) => document.getElementById(id);
const text = (id, value) => ($(id).textContent = value);
const model = {
  active: false,
  progress: 0,
  pace: 0,
  received: !!location.hash,
  selected: false,
  paused: matchMedia("(prefers-reduced-motion: reduce)").matches,
  choose() {
    if (!location.hash && !$("file").disabled) $("file").click();
  },
};
folder($("model"), model);
const segments = Array.from({ length: 48 }, () =>
  $("segments").appendChild(document.createElement("b")),
);
let samples = [],
  history = [],
  size = 0,
  count = 0,
  started = 0,
  preview = false,
  done = false,
  lastDraw = 0;
function motion() {
  $("motion").querySelector("span").textContent = model.paused
    ? "Play motion"
    : "Pause motion";
  $("motion")
    .querySelector("path")
    .setAttribute("d", model.paused ? "M6 4L19 12L6 20Z" : "M8 5v14M16 5v14");
}
motion();
$("motion").onclick = () => {
  model.paused = !model.paused;
  motion();
};
try {
  document.documentElement.classList.toggle(
    "dark",
    localStorage.getItem("theme") === "dark",
  );
} catch {}
$("theme").onclick = () => {
  const dark = document.documentElement.classList.toggle("dark");
  try {
    localStorage.setItem("theme", dark ? "dark" : "light");
  } catch {}
};
export function badge(value) {
  text("state", value);
  $("state").classList.toggle("active", value !== "Idle");
}
function heading(value) {
  $("headline").textContent = value;
  const dot = document.createElement("span");
  dot.textContent = ".";
  $("headline").append(dot);
}
const format = (n) =>
  n >= 1e9
    ? +(n / 1e9).toFixed(2) + " GB"
    : n >= 1e6
      ? +(n / 1e6).toFixed(1) + " MB"
      : n >= 1e3
        ? Math.round(n / 1e3) + " KB"
        : n + " B";
function chart(value) {
  history.push(value);
  if (history.length > 66) history.shift();
  const max = Math.max(1, ...history);
  const points = Array(66 - history.length)
    .fill(0)
    .concat(history);
  $("trace").setAttribute(
    "d",
    points
      .map(
        (v, i) =>
          (i ? "L" : "M") + i * 4 + " " + (29 - (v / max) * 26).toFixed(2),
      )
      .join(" "),
  );
  $("trace").classList.toggle("on", max > 1);
}
function reset() {
  document.querySelectorAll(".meters label")[1].textContent = "Transfer speed";
  model.active = false;
  model.progress = model.pace = 0;
  done = false;
  started = 0;
  history = [];
  samples = [];
  count = size = 0;
  chart(0);
  badge("Idle");
  text("percent", "0");
  text("rate", "—");
  text("unit", "MB/s");
  text("eta", "—");
  text("volume", "Awaiting file");
  segments.forEach((b) => (b.className = ""));
}
function previewEnd() {
  preview = false;
  reset();
  $("demo").querySelector("span").textContent = "Preview transfer";
}
export function selected(n) {
  previewEnd();
  model.selected = true;
  $("demo").hidden = true;
  $("selected").hidden = false;
  $("start").hidden = false;
  document.body.classList.add("busy");
  heading("File ready");
  text("volume", format(n) + " selected");
  badge("Ready");
}
export function stage(value, title) {
  badge(value);
  if (title) heading(title);
}
export function track(n) {
  if (!preview) reset();
  size = n;
  started = performance.now();
  samples = [[started, 0]];
  model.active = true;
  badge(preview ? "Preview" : model.received ? "Receiving" : "Sending");
  if (!model.received && !preview) heading("Sending");
  text("volume", "0 B / " + format(n));
}
export function measure(n) {
  count = n;
}
function draw(now, final = false) {
  const elapsed = Math.max(0.001, (now - started) / 1000);
  if (preview) {
    const f = Math.min(1, elapsed / 14);
    count = Math.round(
      size *
        (f +
          0.017 * Math.sin(12 * f) * Math.sin(PI * f) +
          0.004 * Math.sin(55 * f) * Math.sin(PI * f)),
    );
    if (f === 1) {
      count = size;
      final = true;
      done = true;
      model.active = false;
      badge("Preview done");
    }
  }
  samples.push([now, count]);
  while (samples.length > 2 && samples[1][0] < now - 1800) samples.shift();
  const [then, before] = samples[preview ? Math.max(samples.length - 3, 0) : 0];
  const speed = final
    ? count / elapsed
    : (count - before) / Math.max(0.001, (now - then) / 1000);
  const ratio = Math.min(1, count / size);
  model.progress = ratio;
  model.pace = Math.min(3, Math.log10(1 + speed / 100000));
  text("percent", Math.floor(ratio * 100));
  segments.forEach((b, i) =>
    b.classList.toggle("lit", i < ratio * segments.length),
  );
  const divider =
    speed >= 1e9 ? 1e9 : speed >= 1e6 ? 1e6 : speed >= 1e3 ? 1e3 : 1;
  text("rate", +(speed / divider).toFixed(1));
  text(
    "unit",
    { 1: "B/s", 1000: "KB/s", 1000000: "MB/s", 1000000000: "GB/s" }[divider],
  );
  text("volume", format(count) + " / " + format(size));
  const eta = speed > 0 ? Math.ceil((size - count) / speed) : Infinity;
  text(
    "eta",
    ratio === 1
      ? "0s"
      : elapsed < 1 || !isFinite(eta)
        ? "—"
        : eta >= 3600
          ? Math.floor(eta / 3600) + "h " + Math.floor((eta / 60) % 60) + "m"
          : eta >= 60
            ? Math.floor(eta / 60) + "m " + (eta % 60) + "s"
            : eta + "s",
  );
  chart(speed);
  lastDraw = now;
  if (final)
    document.querySelectorAll(".meters label")[1].textContent = "Average speed";
}
const PI = Math.PI;
setInterval(() => {
  const now = performance.now();
  if (started && !done && now - lastDraw > 205) draw(now);
}, 120);
export function end(success) {
  if (done) return;
  if (started) draw(performance.now(), true);
  done = true;
  model.active = false;
  badge(success ? "Complete" : "Ended");
  if (!model.received) heading(success ? "Delivered" : "Session ended");
}
$("demo").hidden = model.received;
$("demo").onclick = () => {
  document.querySelectorAll(".meters label")[1].textContent = "Transfer speed";
  if (preview) return previewEnd();
  reset();
  preview = true;
  track(240000000);
  $("demo").querySelector("span").textContent = "End preview";
};
$("change").onclick = model.choose;
window.addEventListener("dragover", () => {
  if (!model.received && !$("file").disabled) {
    document.body.classList.add("over");
    model.over = true;
  }
});
for (const event of ["dragleave", "drop", "dragend"])
  window.addEventListener(event, () => {
    document.body.classList.remove("over");
    model.over = false;
  });
if (model.received) {
  text("badge", "Incoming file");
  badge("Invite");
  text("volume", "Waiting for sender");
}
