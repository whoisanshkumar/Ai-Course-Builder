# Security and release limitations

## Implemented controls

- Passwords are bcrypt-hashed with cost 12; sessions are random opaque tokens with only a SHA-256 hash stored in MongoDB. Session cookies are HttpOnly, SameSite=Lax, and Secure in production. Logout deletes the server-side session; password reset invalidates all sessions.
- State-changing requests require an allowlisted Origin and JSON. Authenticated mutations additionally require a per-session CSRF token. Helmet headers, API no-store caching, body size limits, Zod validation and per-process IP rate limits are in place.
- Authenticated resources are scoped to the session user, not caller-provided ownership IDs. Generated quiz answer keys are omitted from course responses and evaluation happens on the server.
- Gemini is called only from the server. Input sizes, output tokens, output structure, quiz options and course counts are bounded; output is rendered as text, not HTML. Two provider attempts maximum are configured, each with a timeout. Daily quota and idempotency records use MongoDB unique indexes.
- Reset tokens are random, hashed at rest, single use and expire. SMTP credentials are server-side only. Logs do not deliberately print request bodies, secrets, or internal errors.

## Important residual risks / release blockers

- **No real database, AI, SMTP, production deployment, or end-to-end run has been verified in the initial environment.** Run the MongoDB suite and isolated live tests before release.
- IP rate limiting is in memory, so limits are per process and reset on restart. Add a shared limiter and account-based brute-force controls before scaling. Configure `TRUST_PROXY` only when the immediate proxy is trusted and overwrites forwarded IP headers.
- Generation runs in-process and a request can outlast a proxy timeout. Idempotency protects retries with the same key while the form remains open, but keys are not persisted across browser reloads. A crash can leave a job pending until the five-minute recovery check; there is no durable worker, global AI concurrency limit, provider cost circuit breaker, or refund for failed quota-consuming attempts. Add a durable queue and reconciliation before production scale.
- Input character limits bound request size but exact Gemini input-token counting is not implemented. Generated material can be inaccurate, biased, or malicious in intent even when schema-valid; the app renders it as plain text. Human review and appropriate content policies are needed for consequential use.
- Email verification is not implemented. Reset email delivery failure is hidden to prevent simple account enumeration, and delivery is not monitored. Implement delivery monitoring and verification before relying on account email identity. Register currently reports duplicate emails, which enables account enumeration.
- Reset links carry a token in the URL and can appear in proxy or browser history. Configure log redaction and short retention, and strengthen the reset-link UX. Prevent external scripts and analytics from collecting URLs.
- MongoDB transactions are not used for course deletion or password reset/session invalidation; partial failures can leave orphaned records or old sessions. Add transactional behavior and failure/recovery tests before release. Quota records are not automatically expired; add retention.
- There are no admin APIs, account deletion/export, backup/restore, alerting, or external security review. No claim of complete security is made.
- `npm audit` is a point-in-time check; continue scanning dependencies and secrets, patch promptly, and use least-privilege credentials, TLS and Atlas network restrictions.

Report suspected vulnerabilities privately to the repository owner. Do not include credentials or user data in public issues.
