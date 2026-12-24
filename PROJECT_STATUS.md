# Project status

**Current phase:** Phase 1 — Core foundation & institute management

**Phase 1 acceptance:** Passed against an isolated local MongoDB database on 2026-12-24.

**Phase 2:** Not started; explicit approval is required before work begins.

## Completed modules

- Separate React/Vite client and Express API, branded login, responsive role dashboards, and institute management.
- Four immutable roles, one-time Owner initialization, password hashing/change/reset, account activation, HTTP-only refresh cookies, refresh rotation, session revocation, and server-side authorization.
- MongoDB-backed users and profiles, course/subject/batch catalog, enrollments, teaching assignments, announcements, settings, website content, audit history, password resets, and sessions.
- Owner institute management APIs; Admin account/content tools; teacher assigned-batch/student access; student own-record access.
- Validation, resource scoping, pagination/search, audit entries, rate limits, Helmet, CORS allowlist, and signed Cloudinary upload parameters.
- Phase 1 acceptance fixes: access JWTs are bound to revocable sessions; temporary-password accounts cannot access management APIs; partial batch updates validate correctly; logout can revoke a session using its access token; mobile student contact data no longer causes horizontal overflow.

## Acceptance results

- Dedicated local MongoDB database, Owner seed, and duplicate-seed refusal: **passed**.
- Real database login/logout for Owner, Admin, Teacher, and Student; dashboards rendered in the browser: **passed**.
- Refresh rotation, replay rejection, session revocation, password change/reset, activation/deactivation: **passed**.
- Admin denied Owner-only routes; Teacher and Student record scopes: **passed**.
- Course, subject, and batch CRUD; real teacher assignment and student enrollment; unique/capacity/history constraints: **passed**.
- Desktop dashboard screenshots captured for Owner, Admin, Teacher, and Student. Student mobile dashboard was captured at 390px; final horizontal-overflow check: **none**.
- Backend tests: **7 passed, 0 failed**. Real MongoDB acceptance suite: **1 passed, 0 failed**.
- Client production build: **passed**. Server syntax: **33 JavaScript files parsed**.
- Dependency audits: **0 vulnerabilities** reported for both server and client.

See [docs/PHASE_1_COMPLETION_REPORT.md](docs/PHASE_1_COMPLETION_REPORT.md) for detailed coverage, resolved findings, pending configuration, security notes, and readiness.

## Pending configuration and release work

- Configure a trusted HTTPS password-reset delivery service. Production password recovery returns `503` until this is configured; development reset-token behavior is only for local testing.
- Configure Cloudinary if institute image uploads are required.
- Before release, set production secrets, HTTPS/secure cookies, exact client origins and trusted proxy hops, managed MongoDB TLS/network restrictions/least-privilege credentials/backups, and complete deployment review with the institute.

## Review notes

- Acceptance used temporary random JWT secrets and disposable test accounts in isolated databases. The temporary local environment file and test databases are not release configuration.
- One initial seed attempt used a temporary URI without an explicit database name and reached MongoDB's default `test` database. Its index build failed on pre-existing duplicate null `loginId` values before creating an Owner. No Owner record was inserted there; the failed initialization may have attempted index changes, and that database was not inspected or intentionally cleaned. All passing acceptance evidence came from separately named, empty `vci_phase1_acceptance_*` databases.
- Initial acceptance runs also caught a session-token implementation error, an imprecise session test assertion, and mobile horizontal overflow; each was corrected and the final full acceptance run passed.

## Next approved tasks

- Complete the pending production provider and deployment configuration before release.
- Do not begin Phase 2 without explicit approval.
