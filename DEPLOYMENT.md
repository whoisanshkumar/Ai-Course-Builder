# Deployment guide

Deployment has **not** been performed or verified. The simplest configuration serves the Vite build and API from the same HTTPS origin using the included `render.yaml`. A same-origin topology avoids cross-site cookie restrictions. Do not deploy real users until the release blockers in SECURITY.md are addressed and tested.

## Prerequisites

1. Provision an isolated MongoDB Atlas database and a least-privilege database user. Configure network access for the backend host; enable backups and TLS. Production startup creates the required indexes, so the database user needs appropriate index privileges.
2. Obtain a Gemini server API key via your provider account and select a currently available model supporting JSON structured output. Configure its name as `GEMINI_MODEL`; the repository deliberately does not hardcode a model. Validate access, output compatibility, quotas and billing in a staging environment.
3. If password reset is required, provision authenticated SMTP and a verified sender. Email verification is not currently implemented.
4. Supply secrets directly through the hosting provider's secret manager, never in chat, Git, Vite variables, or client code.

## Render: single-origin frontend and API

1. Connect this GitHub repository and create a web service using `render.yaml` on the intended branch. Verify Node 22 is selected. Build is `npm ci && npm run build`; start is `npm start`. The server binds to `0.0.0.0:$PORT` and serves `dist` in production.
2. Set `NODE_ENV=production`, `MONGODB_URI`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `CLIENT_ORIGINS`, and `PUBLIC_APP_URL` in the service settings. Set `CLIENT_ORIGINS` and `PUBLIC_APP_URL` to the exact public HTTPS origin (no trailing slash); multiple allowed origins can be comma-separated. Set SMTP variables if enabling password reset. `DAILY_GENERATION_LIMIT` defaults to 3.
3. `TRUST_PROXY=true` is included for a single trusted reverse-proxy hop. Verify the hosting proxy overwrites forwarded IP headers and that the hop count is correct for the actual topology. Otherwise configure it appropriately; incorrect trust allows IP rate-limit bypass.
4. Deploy to staging first. Verify `/api/health`, security headers, cookies, registration/login/logout, CSRF, isolation between two users, real generation, persistence, progress, quiz scoring, reset mail and browser refresh. Verify logs do not contain credentials or reset links. Set up uptime/error alerts and database backups; rehearse restore.
5. Run the isolated integration and E2E tests described in README. Record actual results and only then consider a production rollout. Verify the deployment URL in a browser and review the residual risks.

## Optional Vercel frontend

A separate Vercel frontend needs a same-origin `/api/*` reverse proxy to the backend so browser requests and cookies remain first-party. Configure a Vercel rewrite to the exact approved backend origin, and a separate SPA fallback to `/index.html`; verify `/api` is not swallowed by the fallback. Set backend `CLIENT_ORIGINS` and `PUBLIC_APP_URL` to the Vercel HTTPS origin. Ensure the proxy forwards `Origin`, cookies and `Set-Cookie`, does not cache API responses, and supports generation request durations. Add equivalent security headers for Vercel-served static content. These Vercel-specific settings and the cross-provider topology are not verified here. A backend hostname is intentionally not hardcoded.

## Operations

`GET /api/health` returns 200 only while MongoDB is connected; it does not verify Gemini or SMTP. Monitor provider errors and costs separately. Rotate credentials in the provider and deployment secret manager, restart instances, and revoke affected sessions as appropriate. Never log secrets or full reset URLs. Restrict access to deployment configuration and database backups.
