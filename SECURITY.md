# Security and operational limitations

## Controls implemented

- Passwords use bcrypt cost 12. Random opaque session tokens are stored as SHA-256 hashes with expiry; cookies are HttpOnly, SameSite=Lax, and Secure in production. Verified email is required to authenticate. Password reset changes the password, increments the credential version and deletes sessions in one MongoDB transaction. The version check also invalidates a session created by a concurrent stale login.
- Verification and reset tokens are random, hashed at rest, single-use and time-limited. Links use URL fragments to avoid sending tokens in HTTP requests. SMTP uses authentication and TLS. Verification/resend and reset requests use generic responses, though response timing can still vary.
- MongoDB-backed IP and account rate counters are shared across instances and fail closed if storage is unavailable. Exact Origin checks, JSON-only mutations, per-session CSRF tokens, Helmet headers, no-store API responses, input validation and body-size limits are enabled. Configure the trusted proxy hop carefully; incorrect proxy settings undermine IP throttling.
- All course queries use the authenticated user. Quiz answer keys are not included in learner-facing course details. Results are graded on the server. Course deletion and dependent record cleanup are transactional; progress and quiz writes serialize with deletion on the course document.
- Generation is server-side. A transaction commits the course, daily quota consumption and queued job together. Workers claim jobs with expiring leases and random fencing tokens, and commit job state and validated course content transactionally. Stale workers cannot overwrite a reclaimed job. Retries are bounded; failed generations consume quota.
- AI input character sizes, output tokens, and structured output are bounded and validated; generated content is rendered as text. Logs use allowlisted event names and request IDs, not request bodies, URLs, user information, provider responses or secrets.

## Residual risks and release checks

- Live Gemini, SMTP delivery, Atlas networking, production hosting, and end-to-end behavior still require verification in staging. SMTP failure is logged with a generic event; implement external alerting and delivery monitoring. Existing unverified accounts must use the resend-verification flow.
- MongoDB is a shared dependency for rate limiting, authentication, jobs, and transactions. Its outage causes requests to fail closed. Monitor availability, queue age, lease recovery, SMTP errors, and AI costs; set up backups, restoration tests, and operational alerts. TTL cleanup is asynchronous, and fixed-window counters can allow bursts around window boundaries. Per-account throttles can also be abused to temporarily deny a known account.
- Each API instance processes at most one job at a time, but there is no global concurrency or provider-cost circuit breaker. A crashed worker may take up to the four-minute lease to recover; shutdown deadlines may interrupt in-flight work, which is then retried. API-provider calls can be duplicated after lease expiry or a crash, although stale results are fenced. Quota and job retention policies need operational review.
- Input character bounds do not provide exact Gemini input-token counting. AI content can be inaccurate, biased or malicious in intent despite schema validation. Human review and a content policy are needed for consequential use.
- Verification and reset fragments can remain in email systems or browser history; the frontend removes the fragment after loading. Prevent analytics or extensions from collecting links. Tokens are not logged by this application.
- When upgrading from the earlier in-process generator, drain old API instances first. At startup, legacy generating courses without a job are marked failed. Existing users without verified emails cannot authenticate until they complete verification.
- There is no admin API, account deletion/export, independent security review, global availability guarantee, or verified disaster recovery. Continue dependency and secret scanning, use least-privilege credentials, TLS and Atlas network restrictions. No claim of complete security is made.

Report suspected vulnerabilities privately to the repository owner; do not include credentials or user data in public issues.
