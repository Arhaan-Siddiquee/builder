import {
  random,
  encode,
  decode,
  derive,
  crypt,
  chunk,
  limit,
} from "./crypto.js";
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
  const r = await fetch("/api/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...data }),
  });
  if (!r.ok)
    throw Error(
      {
        410: "Link expired, already claimed or unavailable.",
        429: "Too many transfers. Try later.",
        403: "Access denied.",
      }[r.status] || "Transfer failed. Retry shortly.",
    );
  return action === "read" ? r.arrayBuffer() : r.json();
}
async function retry(fn) {
  for (let i = 0; ; i++)
    try {
      return await fn();
    } catch (e) {
      if (i >= 3 || e.name === "AbortError") throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
}
function display(s) {
  msg("count", s.waiting + " waiting");
  msg(
    "wait",
    s.waiting ? "Waiting files start in order." : "No files waiting.",
  );
  msg("available", fmt(s.free) + " free");
  document.querySelector("meter").value = s.capacity - s.free;
  msg("used", fmt(s.capacity - s.free) + " of 10 GB used or reserved");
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
  $("start").disabled = !f.size || f.size > limit;
  if ($("start").disabled) error(Error("Select a non-empty file up to 10 GB."));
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
  working(true);
  error();
  controller = new AbortController();
  const signal = controller.signal;
  const key = random(),
    secret = random(),
    proof = random(),
    size = file.size,
    pass = $("pass").value;
  const bar = document.querySelector("progress");
  bar.value = 0;
  try {
    msg("phase", "Preparing encryption…");
    const aes = await derive(secret, pass);
    const meta = encode(
      await crypt(
        "encrypt",
        aes,
        0,
        size,
        new TextEncoder().encode(JSON.stringify({ name: file.name, proof })),
      ),
    );
    let s = await retry(() =>
      api("join", { key, size, proof, meta, locked: !!pass }),
    );
    display(s);
    while (s.state === "waiting") {
      msg("phase", "Queue position " + s.position + " · Keep this tab open");
      signal.throwIfAborted();
      await new Promise((r) => {
        const t = setTimeout(r, 30000);
        signal.onabort = () => {
          clearTimeout(t);
          r();
        };
      });
      signal.throwIfAborted();
      s = await retry(() => api("poll", { key }));
      display(s);
    }
    const parts = [];
    for (let start = 0, n = 1; start < size; start += chunk, n++) {
      signal.throwIfAborted();
      msg(
        "phase",
        "Encrypting and uploading part " + n + " of " + Math.ceil(size / chunk),
      );
      const body = await crypt(
        "encrypt",
        aes,
        n,
        size,
        await file.slice(start, start + chunk).arrayBuffer(),
      );
      parts.push(
        await retry(async () => {
          signal.throwIfAborted();
          const { url } = await api("sign", { key, n });
          const r = await fetch(url || "/api/part", {
            method: url ? "PUT" : "POST",
            signal,
            body,
            headers: url ? {} : { "x-ticket": key, "x-index": String(n) },
          });
          if (!r.ok) throw Error("Part upload failed.");
          const tag = url
            ? r.headers.get("ETag")?.replaceAll('"', "")
            : (await r.json()).etag;
          if (!tag) throw Error("Missing transfer receipt.");
          return tag;
        }),
      );
      bar.value = Math.min(100, (100 * (start + chunk)) / size);
    }
    signal.throwIfAborted();
    $("cancel").disabled = true;
    const done = await retry(() => api("finish", { key, parts }));
    $("link").value = location.origin + "/#" + done.id + "." + secret;
    msg("expiry", "One download session · Expires " + time(done.until));
    $("pass").value = "";
    display(done);
    show("progress", false);
    show("result", true);
  } catch (e) {
    await api("cancel", { key })
      .then(display)
      .catch(() => {});
    $("cancel").disabled = false;
    working(false);
    if (!signal.aborted) error(e);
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
  if (!/^[\w-]{43}\.[\w-]{43}$/.test(code)) throw Error("Incomplete link.");
  const [id, secret] = code.split(".");
  const claim = sessionStorage.getItem(id) || random();
  sessionStorage.setItem(id, claim);
  const f = await api("info", { id, claim });
  msg("title", f.locked ? "Password protected" : "Encrypted file");
  msg("details", fmt(f.size) + " · One session · Expires " + time(f.until));
  show("secret", f.locked);
  show("download", true);
  msg("download", "Unlock file");
  $("download").onclick = async () => {
    error();
    try {
      const aes = await derive(secret, $("secret").value);
      const data = await crypt("decrypt", aes, 0, f.size, decode(f.meta));
      const { name, proof } = JSON.parse(new TextDecoder().decode(data));
      const filename = name.replace(/[\\/\x00-\x1f\u202a-\u202e]/g, "_");
      msg("title", filename);
      msg("download", "Save file");
      show("secret", false);
      $("download").onclick = async () => {
        $("download").disabled = true;
        error();
        let writer, dir, tmp;
        try {
          const blobs = [];
          if (window.showSaveFilePicker) {
            const handle = await window.showSaveFilePicker({
              suggestedName: filename,
            });
            writer = await handle.createWritable();
          } else if (f.size > 64 * 1024 * 1024) {
            const { quota, usage } = await navigator.storage.estimate();
            if (quota - usage < f.size)
              throw Error("Insufficient browser storage. Try desktop Chrome.");
            dir = await navigator.storage.getDirectory();
            tmp = random();
            const handle = await dir.getFileHandle(tmp, { create: true });
            writer = await handle.createWritable();
          }
          await retry(() => api("claim", { id, claim, proof }));
          for (let n = 1; n <= Math.ceil(f.size / chunk); n++) {
            const data = await retry(() => api("read", { id, claim, n }));
            const plain = await crypt("decrypt", aes, n, f.size, data);
            if (plain.byteLength !== Math.min(chunk, f.size - (n - 1) * chunk))
              throw Error("Invalid file length.");
            if (writer) await writer.write(plain);
            else blobs.push(plain);
            msg(
              "download",
              "Saving " +
                Math.min(100, Math.floor((100 * n * chunk) / f.size)) +
                "%",
            );
          }
          if (writer) await writer.close();
          if (!writer || dir) {
            const file = dir
              ? await (await dir.getFileHandle(tmp)).getFile()
              : new Blob(blobs);
            const a = document.createElement("a");
            a.href = URL.createObjectURL(file);
            a.download = filename;
            a.click();
            const name = tmp;
            tmp = null;
            setTimeout(() => {
              URL.revokeObjectURL(a.href);
              if (dir) dir.removeEntry(name).catch(() => {});
            }, 300000);
          }
          msg("download", "Transfer complete");
          await retry(() => api("ack", { id, claim })).catch(() =>
            error(Error("Cleanup pending. This session is locked.")),
          );
        } catch (e) {
          if (writer) await writer.abort().catch(() => {});
          if (dir && tmp) await dir.removeEntry(tmp).catch(() => {});
          if (e.name !== "AbortError") error(e);
          $("download").disabled = false;
          msg("download", "Save file");
        }
      };
    } catch {
      error(Error("Incorrect password or invalid link."));
    }
  };
  if (!f.locked) await $("download").onclick();
}
if (code)
  receive().catch((e) => {
    msg("title", "Link unavailable");
    error(e);
  });
else api("status").then(display).catch(error);
