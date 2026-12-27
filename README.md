# Dropwire

[Send a file](https://dropwire-share.vercel.app) · [Cloud app](cloud)

Select one file, optionally set a password, and share the returned link. The sender can leave once the link appears. The link expires 24 hours after upload. Send any password separately.

## Capacity

A 500 MB cap applies to each file. All visitors share a 900 MB pool. Two transfers of 300 MB and 400 MB leave 200 MB. A third 300 MB file waits on the sender’s device. The queue respects arrival order, even if a smaller file behind it would fit.

Keep the tab active while waiting. It checks once per minute. A waiting ticket lapses after six minutes without a heartbeat. Upload reservations last 20 minutes. Closing the tab during upload leaves the reservation until timeout.

## Deployment

Set the Vercel root to `cloud`. Connect a private Blob store and set `BLOB_READ_WRITE_TOKEN` and `DATABASE_URL` as server-only variables. Apply [schema.sql](cloud/schema.sql) to an empty Neon Postgres database. Run `npm ci`, `npm test` and `npm run build` in that directory. Use Vercel's Other preset with the public output directory. For local API development, use `vercel dev` after building.

Postgres holds a versioned queue. Concurrent changes retry if another request reserved space first. Uploads use size-limited tokens and go directly to private Blob storage. Passwords are checked server-side with scrypt. Downloads stream through the function and are saved by the browser. Link expiry is enforced on read. Blob TTL, a daily cleanup and request-time cleanup remove stale transfers. Physical deletion can lag expiry.

## Beta limits

No end-to-end encryption or malware scanning. Only share files you have the right to distribute. Avoid sensitive material. Up to 12 active entries per network address, 300 in total. Large transfers depend on browser memory, network speed and function timeouts. Storage reservations do not track monthly provider operation or bandwidth quotas. Check usage before promoting the service publicly.

The previous Go and Vite prototype remains in [shareables](shareables). It uses local disk and is separate from the deployed app.
