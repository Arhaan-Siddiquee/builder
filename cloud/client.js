import { create } from "qrcode";
import { selected, stage, track, measure, end } from "./monitor.js";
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
let file,
  busy = false;
function select(f) {
  if (busy || !f || location.hash) return;
  if (!f.size) return error(Error("Select a non-empty file."));
  selected(f.size);
  error();
  file = f;
  msg("filename", f.name);
  msg("hint", fmt(f.size));
  $("start").disabled = !f.size;
  if ($("start").disabled) error(Error("Select a non-empty file."));
}
$("file").onchange = (e) => select(e.target.files[0]);
$("zone").onclick = () => $("file").click();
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
const hex = (b) =>
  Array.from(new Uint8Array(b), (v) => v.toString(16).padStart(2, "0")).join(
    "",
  );
const random = () => crypto.getRandomValues(new Uint8Array(32));
const encode = (b) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (s) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const sender = !code;
let pc,
  dc,
  session,
  id,
  key,
  finished = false,
  writer,
  temp,
  dir,
  timer,
  done = 0,
  acked = 0,
  total = 0,
  name,
  parts = [],
  phase = "idle";
async function signal(action, box) {
  const response = await fetch("/api/direct", {
    method: "POST",
    keepalive: action === "close",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, id, key, box }),
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(data.error || "Unable to establish connection.");
  return data;
}
async function init(secret) {
  id = hex(await crypto.subtle.digest("SHA-256", secret));
  session = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  pc = new RTCPeerConnection({
    iceServers: [
      {
        urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"],
      },
    ],
  });
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed")
      stop("Direct connection failed. Try another network and a fresh link.");
  };
}
const options = (type) => ({
  name: "AES-GCM",
  iv: crypto.getRandomValues(new Uint8Array(12)),
  additionalData: new TextEncoder().encode(type),
});
async function seal(desc) {
  await pc.setLocalDescription(desc);
  for (let i = 0; i < 80 && pc.iceGatheringState !== "complete"; i++)
    await sleep(100);
  if (!pc.localDescription.sdp.includes("a=candidate:"))
    throw Error(
      "No direct network route found. Check browser WebRTC settings or try another network.",
    );
  const opt = options(desc.type);
  const data = await crypto.subtle.encrypt(
    opt,
    session,
    new TextEncoder().encode(pc.localDescription.sdp),
  );
  return encode(opt.iv) + encode(data);
}
async function openBox(type, box) {
  const sdp = await crypto.subtle.decrypt(
    { ...options(type), iv: decode(box.slice(0, 16)) },
    session,
    decode(box.slice(16)),
  );
  await pc.setRemoteDescription({ type, sdp: new TextDecoder().decode(sdp) });
}
function status(text) {
  msg(sender ? "phase" : "details", text);
}
function stop(reason) {
  if (finished) return;
  finished = true;
  end(!reason || reason === "File received.");
  clearTimeout(timer);
  if (sender && id && key) signal("close").catch(() => {});
  dc?.close();
  pc?.close();
  if (writer)
    writer
      .abort()
      .catch(() => {})
      .finally(() => {
        if (temp) dir.removeEntry(temp).catch(() => {});
      });
  show("result", false);
  $("scan").close();
  show("cancel", false);
  show("download", false);
  if (!sender)
    msg(
      "title",
      reason && reason !== "File received." ? "Connection ended" : name,
    );
  status(
    reason || (sender ? "Recipient received the file." : "File received."),
  );
  if (sender) {
    show("start", true);
    $("start").disabled = false;
    msg("start", "Send another file");
    $("start").onclick = () => location.reload();
  }
}
function timeout(ms) {
  clearTimeout(timer);
  timer = setTimeout(
    () =>
      stop("Connection timed out. Keep both tabs open and try a fresh link."),
    ms,
  );
}
function send(type, data = {}) {
  dc.send(JSON.stringify({ type, ...data }));
}
function report(bytes) {
  measure(bytes);
  const percent = (100 * bytes) / total;
  $(sender ? "outgoing" : "incoming").value = percent;
  status(fmt(bytes) + " of " + fmt(total) + " · " + Math.floor(percent) + "%");
}
async function pump() {
  phase = "sending";
  track(total);
  show("result", false);
  $("scan").close();
  const packet = Math.min(32768, pc.sctp?.maxMessageSize || 16384);
  while (done < total && !finished) {
    if (dc.bufferedAmount > 1048576 || done - acked >= 4194304) {
      await sleep(12);
      continue;
    }
    const data = await file.slice(done, done + packet).arrayBuffer();
    if (!data.byteLength) throw Error("File unavailable.");
    dc.send(data);
    done += data.byteLength;
  }
  if (!finished) {
    phase = "draining";
    send("end");
  }
}
async function save() {
  $("download").disabled = true;
  try {
    if (window.showSaveFilePicker) {
      const handle = await window.showSaveFilePicker({ suggestedName: name });
      writer = await handle.createWritable();
    } else if (total > 67108864) {
      const { quota, usage } = await navigator.storage.estimate();
      if (!(quota - usage > total))
        throw Error("Not enough temporary space. Try desktop Chrome or Edge.");
      dir = await navigator.storage.getDirectory();
      temp = hex(random());
      writer = await (
        await dir.getFileHandle(temp, { create: true })
      ).createWritable();
    }
    phase = "receiving";
    track(total);
    show("download", false);
    show("incoming", true);
    report(0);
    timeout(120000);
    send("accept");
  } catch (e) {
    $("download").disabled = false;
    if (e.name !== "AbortError") error(e);
  }
}
async function handle(data) {
  if (finished) return;
  if (typeof data !== "string") {
    if (
      phase !== "receiving" ||
      !data.byteLength ||
      data.byteLength > 32768 ||
      done + data.byteLength > total
    )
      throw Error("Invalid data.");
    if (writer) await writer.write(data);
    else parts.push(data);
    done += data.byteLength;
    if (done - acked >= 524288 || done === total) {
      acked = done;
      send("ack", { bytes: done });
      report(done);
      timeout(120000);
    }
    return;
  }
  if (data.length > 8192) throw Error();
  const m = JSON.parse(data);
  if (sender) {
    if (m.type === "accept" && phase === "offered") {
      timeout(120000);
      pump().catch(() => stop("Sending failed. Create a new link."));
      return;
    }
    if (
      m.type === "ack" &&
      Number.isSafeInteger(m.bytes) &&
      m.bytes > acked &&
      m.bytes <= done
    ) {
      acked = m.bytes;
      report(acked);
      timeout(120000);
      return;
    }
    if (m.type === "saved" && phase === "draining" && acked === total) {
      send("bye");
      stop();
      return;
    }
  } else {
    if (
      m.type === "meta" &&
      phase === "idle" &&
      Number.isSafeInteger(m.size) &&
      m.size > 0 &&
      typeof m.name === "string"
    ) {
      phase = "offered";
      stage("Connected", "Connected");
      total = m.size;
      msg("volume", fmt(total) + " incoming");
      name = m.name.replace(/[\\/\x00-\x1f\u202a-\u202e]/g, "_");
      msg("title", name);
      status(fmt(total) + " · Ready to receive");
      msg("download", "Save file");
      show("download", true);
      $("download").disabled = false;
      $("download").onclick = save;
      return;
    }
    if (m.type === "end" && phase === "receiving" && done === total) {
      phase = "saved";
      if (writer) await writer.close();
      if (!writer || dir) {
        const blob = dir
          ? await (await dir.getFileHandle(temp)).getFile()
          : new Blob(parts);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(a.href);
          if (temp) dir.removeEntry(temp).catch(() => {});
        }, 300000);
      }
      writer = null;
      parts = [];
      status("File received.");
      send("saved");
      return;
    }
    if (m.type === "bye" && phase === "saved") {
      stop();
      return;
    }
  }
  throw Error("Unexpected message.");
}
function attach(channel) {
  if (dc) {
    channel.close();
    return;
  }
  dc = channel;
  dc.binaryType = "arraybuffer";
  let chain = Promise.resolve();
  dc.onmessage = (e) => {
    chain = chain
      .then(() => handle(e.data))
      .catch(() =>
        stop("Transfer failed. Check disk space and try a fresh link."),
      );
  };
  dc.onclose = () =>
    stop(
      !sender && phase === "saved" && done === total && !writer
        ? "File received."
        : "Peer disconnected. Start again with a fresh link.",
    );
  dc.onopen = () => {
    timeout(900000);
    if (sender) {
      phase = "offered";
      stage("Connected", "Connected");
      total = file.size;
      show("result", false);
      $("scan").close();
      status("Connected. Waiting for the recipient to save…");
      signal("close").catch(() => {});
      send("meta", { name: file.name, size: total });
    }
  };
}
$("cancel").onclick = () => stop("Transfer cancelled.");
window.addEventListener("pagehide", () => {
  if (pc) stop("Connection closed.");
});
$("start").onclick = async () => {
  if (busy || !file) return;
  busy = true;
  show("change", false);
  stage("Linking", "Preparing");
  $("file").disabled = true;
  show("start", false);
  show("progress", true);
  status("Preparing secure link…");
  try {
    const secret = random();
    key = hex(random());
    await init(secret);
    attach(pc.createDataChannel("file"));
    const box = await seal(await pc.createOffer());
    if (finished) return;
    const { expires } = await signal("create", box);
    if (finished) {
      signal("close").catch(() => {});
      return;
    }
    $("link").value = location.origin + "/#d." + encode(secret);
    msg("expiry", "Connect by " + time(expires));
    show("result", true);
    stage("Waiting", "Share the link");
    status("Waiting for one recipient…");
    timeout(900000);
    while (!finished) {
      await sleep(2500);
      if (finished) return;
      const r = await signal("poll");
      if (r.box) {
        $("scan").close();
        stage("Linking", "Connecting");
        status("Connecting devices…");
        timeout(60000);
        await openBox("answer", r.box);
        return;
      }
    }
  } catch (e) {
    stop(e.message);
  }
};
if (code.startsWith("d.")) {
  show("send", false);
  show("receive", true);
  msg("title", "Direct invitation");
  status(
    "Connect only if you trust the sender. Your IP address may be visible to them. Keep this tab open.",
  );
  show("download", true);
  msg("download", "Connect to sender");
  $("download").onclick = async () => {
    show("download", false);
    $("scan").close();
    stage("Linking", "Connecting");
    status("Connecting devices…");
    timeout(60000);
    try {
      if (!/^d\.[\w-]{43}$/.test(code)) throw Error("Incomplete link.");
      await init(decode(code.slice(2)));
      pc.ondatachannel = (e) => attach(e.channel);
      await openBox("offer", (await signal("offer")).box);
      await signal("answer", await seal(await pc.createAnswer()));
    } catch (e) {
      stop(e.message);
    }
  };
} else if (code)
  receive().catch((e) => {
    msg("title", "Link unavailable");
    error(e);
  });

$("dismiss").onclick = () => $("scan").close();
$("qr").onclick = () => {
  const { modules } = create($("link").value, { errorCorrectionLevel: "M" });
  const canvas = $("qrimage"),
    g = canvas.getContext("2d");
  canvas.width = canvas.height = (modules.size + 8) * 8;
  g.fillStyle = "white";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "black";
  for (let y = 0; y < modules.size; y++)
    for (let x = 0; x < modules.size; x++)
      if (modules.get(y, x)) g.fillRect((x + 4) * 8, (y + 4) * 8, 8, 8);
  $("scan").showModal();
};
