import { put } from "@vercel/blob/client";
const $ = (id) => document.getElementById(id);
const show = (id, visible) => ($(id).hidden = !visible);
const msg = (id, value) => ($(id).textContent = value);
const error = (e) => msg("error", e?.message || "");
const fmt = (n) =>
  n < 1000
    ? n + " B"
    : n < 1e6
      ? (n / 1000).toFixed(1) + " KB"
      : +(n / 1e6).toFixed(2) + " MB";
const time = (n) => new Date(n).toLocaleString();
const code = location.hash.slice(1);
window.onhashchange = () => location.reload();
$("help").onclick = () => document.querySelector("dialog").showModal();
$("close").onclick = () => document.querySelector("dialog").close();
async function api(action, data = {}) {
  const response = await fetch("/api/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => ({}))).error ||
        "Request failed. Please retry.",
    );
  return action === "download" ? response : response.json();
}
function display(s) {
  msg("count", s.waiting + " waiting");
  msg(
    "wait",
    s.waiting ? "Waiting files start in order." : "No files waiting.",
  );
  msg("available", fmt(s.free) + " free");
  document.querySelector("meter").value = s.capacity - s.free;
  msg("used", fmt(s.capacity - s.free) + " of 900 MB used or reserved");
  msg("next", s.next ? "Next expiry · " + time(s.next) : "");
}
let file,
  busy = false,
  controller;
function select(f) {
  if (busy || !f) return;
  error();
  file = f;
  msg("filename", f.name);
  msg("hint", fmt(f.size) + " · Click to change");
  $("start").disabled = !f.size || f.size > 500000000;
  if ($("start").disabled)
    error(Error("Select a non-empty file up to 500 MB."));
}
$("file").onchange = (e) => select(e.target.files[0]);
$("zone").onkeydown = (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    $("file").click();
  }
};
window.ondragover = (e) => {
  e.preventDefault();
  $("zone").classList.add("over");
};
window.ondragleave = () => $("zone").classList.remove("over");
window.ondrop = (e) => {
  e.preventDefault();
  window.ondragleave();
  select(e.dataTransfer.files[0]);
};
$("cancel").onclick = () => controller?.abort();
function working(on) {
  busy = on;
  $("file").disabled = $("pass").disabled = on;
  show("start", !on);
  show("progress", on);
}
$("start").onclick = async () => {
  if (!file || busy) return;
  error();
  working(true);
  $("cancel").disabled = false;
  const key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  controller = new AbortController();
  const signal = controller.signal;
  const bar = document.querySelector("progress");
  bar.value = 0;
  msg("phase", "Reserving space…");
  try {
    let s = await api("join", {
      key,
      name: file.name,
      size: file.size,
      password: $("pass").value,
    });
    display(s);
    while (s.state === "waiting") {
      signal.throwIfAborted();
      msg(
        "phase",
        "Queue position " +
          s.position +
          " · Keep this tab open. Your file is still on your device.",
      );
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 60000);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
      signal.throwIfAborted();
      s = await api("poll", { key });
      display(s);
    }
    signal.throwIfAborted();
    msg("phase", "Uploading…");
    await put(s.path, file.slice(0, file.size, "application/octet-stream"), {
      access: "private",
      token: s.token,
      contentType: "application/octet-stream",
      abortSignal: signal,
      onUploadProgress: (p) => {
        bar.value = p.percentage;
        msg("phase", "Uploading · " + Math.round(p.percentage) + "%");
      },
    });
    $("cancel").disabled = true;
    msg("phase", "Verifying upload…");
    const done = await api("finish", { key });
    display(done);
    $("link").value = location.origin + "/#" + done.code;
    msg("expiry", "Expires " + time(done.until));
    $("pass").value = "";
    show("progress", false);
    show("result", true);
    $("file").disabled = true;
  } catch (e) {
    msg("phase", "Releasing reservation…");
    try {
      display(await api("cancel", { key }));
    } catch {}
    if (!signal.aborted)
      error(
        Error(
          e.message?.startsWith("Vercel Blob")
            ? "Upload failed. Please retry."
            : e.message,
        ),
      );
    working(false);
  }
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("link").value);
    msg("copy", "Copied ✓");
  } catch {
    $("link").select();
    msg("copy", "Select and copy the link");
  }
};
async function receive() {
  show("send", false);
  show("receive", true);
  const f = await api("info", { code });
  msg("title", f.name);
  msg("details", fmt(f.size) + " · Expires " + time(f.until));
  show("secret", f.locked);
  show("download", true);
  $("download").onclick = async () => {
    error();
    $("download").disabled = true;
    msg("download", "Downloading…");
    try {
      const response = await api("download", {
        code,
        password: $("secret").value,
      });
      const blob = await response.blob();
      if (blob.size !== f.size)
        throw Error("Incomplete download. Please retry.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = f.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) {
      error(e);
    } finally {
      $("download").disabled = false;
      msg("download", "Download file ↓");
    }
  };
}
if (code)
  receive().catch((e) => {
    msg("title", "Link unavailable");
    error(e);
  });
else {
  const refresh = () =>
    api("status")
      .then(display)
      .catch(() => msg("wait", "Unable to check storage. Retry shortly."));
  refresh();
  setInterval(() => {
    if (!busy && !document.hidden) refresh();
  }, 180000);
}
