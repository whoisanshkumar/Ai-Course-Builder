# AI Course Builder

A React/Vite learning interface backed by an Express API, MongoDB and server-side Gemini integration. Course generation is handled by a durable MongoDB-backed worker. See [SECURITY.md](SECURITY.md) and [DEPLOYMENT.md](DEPLOYMENT.md) before deployment. A Vercel project has been provisioned, but no complete production stack has been deployed or verified end to end against real Gemini, SMTP, Atlas, or hosting.

## Local setup

1. Install Node.js 22.13+ and npm. Run `npm ci`.
2. Start a **MongoDB replica set** (transactions are required). If Docker is available:
   ```sh
   docker compose up -d
   docker compose exec mongo mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"127.0.0.1:27017"}]})'
   ```
   Run the initiate command only once for a new volume. Wait for the replica set to elect its primary. The bundled MongoDB setup is for development only; its port is bound to localhost and it has no authentication.
3. Copy `.env.example` to `.env`. Set `MONGODB_URI` to the replica-set URI, exact browser `CLIENT_ORIGINS`, and `PUBLIC_APP_URL`. Configure SMTP before registering users; the service requires SMTP authentication and TLS. For real course generation configure `GEMINI_API_KEY` and a `GEMINI_MODEL` available to your account that supports JSON structured output. Keep these values private; `.env` is ignored by Git. Production requires AI and SMTP settings at startup.
4. Run `npm run dev` and open `http://localhost:5173`. Vite proxies `/api` to port 4000. Registration sends a verification email; verify the address before logging in. Password-reset and verification tokens are stored hashed, are expiring and single-use, and are delivered in the URL fragment rather than the HTTP request URL.

The API fails startup if MongoDB cannot be reached or does not support transactions. Its MongoDB-backed worker is started alongside the API. Generation requests return 202 and the course page polls real queue status. A worker leases each job and another instance can recover expired leases after a crash. Failed requests can be retried from their saved input and consume a new generation allowance. A hash of the request and an idempotency key are retained in browser session storage only while a submission has an uncertain result; course text is not stored there.

## Quality checks

- `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm audit --audit-level=high`
- MongoDB integration tests require a **dedicated disposable replica-set database**: the suite drops it before and after running. The database name must end in `_test`.
  ```sh
  TEST_MONGODB_URI='mongodb://127.0.0.1:27017/course_builder_test?replicaSet=rs0&directConnection=true' npm test
  ```
  These use real MongoDB but mock Gemini and email delivery. Without the variable the database suite is skipped. CI provisions an isolated replica set and exercises an API startup/readiness check. The CI browser test runs the real frontend and API against that database, while substituting deterministic Gemini and SMTP providers in an explicitly test-only harness. This does not verify the live providers.
- `npm run test:e2e` skips the real workflow unless `E2E_REAL_GENERATION=1`, `E2E_BASE_URL`, `E2E_EMAIL` and `E2E_PASSWORD` are provided. Use a **pre-verified disposable test account** in an isolated environment; real generation can incur cost. Supply credentials via environment settings, not chat. Install Chromium with `npx playwright install chromium`. The opt-in browser test exercises login, generation, progress, quiz, persistence, logout and re-login; registration/email delivery still need separate live testing.

## Structure

- `server/src/`: API, Mongoose models, security middleware, transactional operations, mail, AI service and durable generation worker.
- `src/`: React UI and API client.
- `tests/` and `e2e/`: unit/UI/perimeter and database integration tests, plus an opt-in browser workflow.
- `.github/workflows/ci.yml`, `render.yaml`, `vercel.json`: verification and opt-in deployment configuration. See [DEPLOYMENT.md](DEPLOYMENT.md) for provider setup, protected CI/CD, monitoring and release gates.

See [docs/IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) for phase status and outstanding verification.
