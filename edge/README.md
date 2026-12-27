# Dropwire on Cloudflare

Separate Worker deployment. Existing Vercel links continue using the original app. Never redirect old links to the new origin: their formats differ.

## Run

Use Node 24, npm ci, npm test, and npx wrangler dev. Local mode uses the R2 binding with 16 MiB parts through the Worker. The binding also works in production without any S3 keys. Keep the bucket private. A single SQLite Durable Object serializes admission and claims, with at most 150 entries and 8 per IP. The 10 GB pool measures plaintext in flight and stored, not a billing cap. Abandoned reservations count for four hours. The service may incur fees. Configure usage alerts and abuse controls before promoting it.

## Deploy

Enable R2. Create the dedicated bucket dropwire-private. Set a backup lifecycle rule to abort incomplete multipart uploads after one day and expire objects after two days. Keep public access disabled. Deploy with npm run deploy from this directory after signing into Wrangler, or connect this repository to Workers Builds with edge as the root and npm run deploy as the deploy command.

For direct multipart PUT, configure the bucket CORS policy using cors.json with your exact Worker origin. Create an Object Read & Write S3 key scoped to this bucket only. Set the Worker secrets R2_KEY and R2_SECRET, then R2_ACCOUNT (the account ID) last. No credentials belong in Git or frontend assets. Verify the browser PUT includes a signed content length and exposes ETag. Remove R2_ACCOUNT to switch back to binding uploads.

## Transfer contract

A fresh random 256-bit link secret and optional password derive a non-exportable AES-GCM key via PBKDF2-SHA256. Each key is unique to one upload. The encrypted manifest uses index zero. Parts use consecutive indexes with the size and index authenticated. Retries resend identical ciphertext. The fragment is never included in API requests. The server sees size, timing, a network identifier and a claim proof. The link and password must be delivered separately. Hosting compromise, browser extensions, copied links and recipients retaining files are outside this protection.

One download session wins the atomic claim. That tab can retry during the shorter of four hours or the remaining 24-hour lifetime. The server deletes on the browser's completion acknowledgement. This confirms decryption and handoff, not permanent disk persistence. After interrupted sessions the alarm handles cleanup. Temporary OPFS files can remain if the tab closes during export. Browser quota and disk space matter. The client retries parts in place. Refreshing during upload requires starting over.

Before rollout, exercise direct PUT and ETag CORS, private access, two simultaneous recipients, cancellation, expiry, an interrupted connection and a 10 GB transfer in target browsers. Do not use real confidential data for these tests.
