# AI Course Builder

A React/Vite learning interface and an Express/MongoDB API for generating courses with Gemini, completing lessons, and taking quizzes. This repository is an initial implementation, **not yet verified for production**. See [DEPLOYMENT.md](DEPLOYMENT.md) and [SECURITY.md](SECURITY.md) for prerequisites and release blockers.

## Requirements

- Node.js 22.13 or newer and npm.
- A MongoDB instance. `docker compose up -d` starts a local, development-only instance if Docker is available.
- For real generation: a Gemini API key and a model available to that account which supports JSON structured output. Set them in local environment variables; do not put secrets in browser variables or Git.

## Run locally

1. `npm ci`
2. `cp .env.example .env` and configure `MONGODB_URI`. For generation configure `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env`. The server refuses to start without a database; generation reports unavailable when the AI configuration is missing.
3. `npm run dev` starts the API on port 4000 and Vite on port 5173. Open `http://localhost:5173`. Vite proxies `/api` to the API, so the browser uses same-origin requests. If using a different browser origin, add its exact origin to `CLIENT_ORIGINS`.

Optional SMTP settings enable password reset. Without them the endpoint returns an explicit configuration error. Email verification is not implemented and `emailVerified` is informational, not an access control.

## Commands

| Command                        | Purpose                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| `npm run typecheck`            | Check frontend and backend types                                                    |
| `npm run lint`                 | ESLint                                                                              |
| `npm test`                     | Vitest unit, UI, and API tests; MongoDB suite is skipped without `TEST_MONGODB_URI` |
| `npm run build`                | Compile API and build frontend                                                      |
| `npm start`                    | Run compiled API; in production it also serves `dist`                               |
| `npm run test:e2e`             | Playwright; live workflow is opt-in and skipped by default                          |
| `npm audit --audit-level=high` | Dependency audit                                                                    |

### Database tests

**Use a dedicated disposable database:** the integration tests drop it before and after the suite. The database name must end with `_test`. For example:

```sh
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/course_builder_test npm test
```

These tests exercise the real MongoDB driver and API but mock Gemini. CI configures a MongoDB service for this suite. CI configuration is provided; its execution has not been verified from this checkout.

### Live end-to-end test

The Playwright workflow creates a real user and generates a real course (and can incur provider cost). Run only against an isolated running environment with MongoDB and Gemini configured:

```sh
npx playwright install chromium
E2E_BASE_URL=http://localhost:5173 E2E_REAL_GENERATION=1 npm run test:e2e
```

It is skipped unless explicitly enabled. The current E2E workflow covers registration, generation, lesson completion, quiz submission, persistence across reload, and logout; it does not yet cover every requested scenario, including login after logout or password reset.

## Structure

- `src/`: React application, routing, API client, and styling.
- `server/src/`: configuration, Mongoose models, API routes, security middleware, Gemini service and validators.
- `tests/`, `e2e/`: unit, UI, perimeter, owner-scope, MongoDB integration, and opt-in browser tests.
- `render.yaml`, `.github/workflows/ci.yml`: deployment and CI starting points.

Course-generation requests use an idempotency key and a MongoDB-backed daily per-user quota. Generation currently runs in the API process, not a durable queue. Interrupted jobs are marked failed after five minutes when the user next accesses course routes. See security documentation for limitations before release.
