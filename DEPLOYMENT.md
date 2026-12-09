# Deployment guide

The included Render manifest is a starting point, not a verified deployment. Prefer serving the frontend and API from one HTTPS origin to avoid cross-site cookie restrictions. Review SECURITY.md and test in staging before accepting real users.

## Prerequisites

1. Provision a MongoDB Atlas replica set or sharded cluster with transactions enabled, TLS, network access from the backend, least-privilege credentials, index creation permission, backups and restore procedures. The API refuses standalone MongoDB connections.
2. Provision a Gemini server API key and select a currently available model supporting JSON structured output. The model is configured via `GEMINI_MODEL`; verify real output and billing in staging.
3. Provision authenticated TLS SMTP and a verified sender. Registration requires email verification, and production startup requires SMTP settings. Test verification, resend, reset and mail-failure alerting.
4. Configure all credentials in the hosting secret manager; never commit them or paste them into chat. Public Vite variables must not contain private keys.

## Render single-origin setup

1. Connect the repository and create a service from `render.yaml` on the intended branch. Build: `npm ci && npm run build`. Start: `npm start`. The Node 22 server binds to `0.0.0.0:$PORT`, serves `dist`, and starts a leased generation worker.
2. Configure `MONGODB_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `CLIENT_ORIGINS`, and `PUBLIC_APP_URL` in service settings. Browser origins and `PUBLIC_APP_URL` must be exact HTTPS origins without paths or trailing slashes, and `PUBLIC_APP_URL` must appear in `CLIENT_ORIGINS`. `DAILY_GENERATION_LIMIT` defaults to 3.
3. The manifest sets `TRUST_PROXY=true` for one trusted reverse-proxy hop. Verify the actual host overwrites forwarded headers and that the hop count matches the deployment. Incorrect proxy trust can defeat IP rate limits.
4. Drain any old in-process-generator instances before deploying the worker version. Startup marks legacy generating courses that lack a durable job as interrupted; tell affected users to retry.
5. Verify `/api/health`, cookies, headers, registration/verification, reset mail, isolation between users, generation, persistence, progress, grading, job recovery, and logout. Run the disposable database tests and opt-in live browser test. Configure uptime, queue-age, delivery-failure and AI-cost alerts, backups and restoration drills. Verify the public URL before claiming deployment success.

## Optional Vercel frontend

A separate Vercel frontend requires a same-origin `/api/*` reverse proxy to the exact backend origin, plus an SPA fallback that does not swallow API requests. Configure the backend's allowed origin and public URL to the frontend origin. Verify forwarding of Origin, Cookie and Set-Cookie, no API caching, appropriate static-content security headers, and proxy compatibility. No Vercel project or rewrite has been created or verified.

`GET /api/health` indicates MongoDB connection readiness; it does not verify Gemini, SMTP, queue throughput or backup health. Rotate credentials in the provider/secret manager, restart instances and invalidate affected sessions when necessary.

### MongoDB transport security

In production, MongoDB SRV connections use TLS by default; standard `mongodb://` URIs must explicitly include `tls=true`. Explicit TLS disablement or certificate/hostname verification bypass options are rejected at startup. Validate the actual connection and certificate chain in staging. For development preview hosts beyond localhost/IP and Arena's `.e2b.app`, set `DEV_ALLOWED_HOSTS` to a comma-separated list of exact trusted hostnames before starting Vite; never use a wildcard or expose the dev server as a production service.
