export const chunk = 16 * 1024 * 1024,
  limit = 10 ** 10;
export const encode = (b) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
export const decode = (s) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
export const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const bytes = (s) => new TextEncoder().encode(s);
export async function derive(secret, password) {
  const raw = await crypto.subtle.importKey(
    "raw",
    bytes(secret + "|" + password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: decode(secret),
      iterations: 600000,
    },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export function crypt(method, key, index, size, data) {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(8, index);
  return crypto.subtle[method](
    {
      name: "AES-GCM",
      iv,
      additionalData: bytes("dropwire-v1/" + size + "/" + index),
    },
    key,
    data,
  );
}
