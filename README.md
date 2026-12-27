# Dropwire

[Open Direct Share](https://dropwire-share.vercel.app)

Choose a file, create a link and send it privately. One recipient opens the link, connects and selects **Save file**. Both devices must stay online with the tabs open. They can be on different networks. Unused invitations expire in 15 minutes.

## How it works

The browser creates a reliable ordered WebRTC data channel. The file is read in small chunks with a bounded acknowledgement window. The receiver writes to a selected file when possible. Other browsers use memory for files up to 64 MiB and temporary origin-private storage for larger files. On those browsers the completion message confirms browser receipt, not that the user saved the exported download. Quotas, disk space and browser support determine the practical limit.

The URL fragment carries a random secret. Browser Web Crypto encrypts connection offers and answers using AES-GCM. Neon holds this encrypted signaling data, a room ID, a hashed owner token, hashed network identifier and expiry. A conditional update admits one answer. Connected rooms are removed on sender notification. Abandoned entries expire logically after 15 minutes and are cleaned up on creation or by the daily job. No new files are stored by the app.

Google and Cloudflare STUN help devices discover their network addresses. Peers may learn each other’s IP addresses. A link is a bearer credential. Anyone with it can connect first. Use a trusted messaging channel. There is no TURN relay or storage fallback. Restrictive NAT, firewalls, suspended tabs or blocked UDP can prevent transfers. Start over with a new link after interruption.

## Maintenance

Vercel builds the cloud directory using npm ci and npm run build. Apply schema.sql to Neon and configure DATABASE_URL. The legacy read-only Cloud Share route uses the existing private Blob binding until old links expire. The original shareables prototype and edge R2 experiment are separate and inactive.
