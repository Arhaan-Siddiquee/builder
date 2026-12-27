# Dropwire

For when you want to send someone a file and you’re both online.

[Open Dropwire](https://dropwire-share.vercel.app) · [How the connection works](#under-the-hood)

Pick a file, create a link, and send it to the other person. If it’s your own phone, just scan the QR code. On the receiving device, tap **Connect to sender**, then **Save file**.

**Keep both tabs open until it’s done.** You can be on different Wi-Fi networks, or in different countries. The link gives one person 15 minutes to connect. Once you’re connected, the transfer can run longer.

Curious about the moving folder? Hit **Preview transfer**. It runs a short demo without touching your files.

## A few things worth knowing

- Share the link privately. Whoever connects first gets the file.
- There’s no set file size limit. For big files, desktop Chrome or Edge can write straight to disk. Other browsers may need extra temporary space.
- If the connection drops, start over with a fresh link. Some school and office networks block direct connections. Switching to a hotspot can help.

## Under the hood

The file goes from one browser to the other over an encrypted WebRTC data channel. Dropwire’s server helps the two browsers find each other. It never receives the file.

The bit after `#` in the link stays in the browser. It’s used to encrypt the connection details before they reach the server. Neon stores those encrypted details temporarily, along with a room ID, hashed owner and network identifiers, and an expiry time. Direct connections can reveal your IP address to the other person.

The speed graph uses bytes the receiving device has acknowledged. The time estimate changes as the connection speeds up or slows down.

## Running it locally

The live app lives in [cloud](cloud). The repo is still called `builder`.

1. Run [cloud/schema.sql](cloud/schema.sql) in a Neon Postgres database.
2. Set `DATABASE_URL` in `cloud/.env.local`. Keep it out of Git.
3. From the repo root, run the commands below. Choose **Other** if Vercel asks for a framework.

```sh
cd cloud
npm ci
npm run build
npx vercel dev
```

The signaling API expects HTTPS. For a real transfer between devices, use an HTTPS deployment with `cloud` as the project root and set `DATABASE_URL` there too. The old Blob token is only needed to serve legacy cloud links.

[shareables](shareables) is the original Go prototype. [edge](edge) is an experiment with Cloudflare R2. Neither runs on the live site.
