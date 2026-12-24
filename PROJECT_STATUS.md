# Project status

**Current phase:** Phase 2 — Learning-management modules

**Phase 1 acceptance:** Passed against an isolated local MongoDB database on 2026-12-24.

**Phase 2 acceptance:** Passed against a dedicated local MongoDB database on 2026-12-24. Phase 3 has not started.

## Completed modules

- Separate React/Vite client and Express API, branded login, responsive role dashboards, and institute management.
- Four immutable roles, one-time Owner initialization, password hashing/change/reset, account activation, HTTP-only refresh cookies, refresh rotation, session revocation, and server-side authorization.
- MongoDB-backed users and profiles, course/subject/batch catalog, enrollments, teaching assignments, announcements, settings, website content, audit history, password resets, and sessions.
- Owner institute management APIs; Admin account/content tools; teacher assigned-batch/student access; student own-record access.
- Validation, resource scoping, pagination/search, audit entries, rate limits, Helmet, CORS allowlist, and signed Cloudinary upload parameters.
- Phase 1 acceptance fixes: access JWTs are bound to revocable sessions; temporary-password accounts cannot access management APIs; partial batch updates validate correctly; logout can revoke a session using its access token; mobile student contact data no longer causes horizontal overflow.
- Attendance: persisted present/absent/leave records, unique student/batch/subject/date constraint, teacher assignment checks, Owner corrections with before/after audit, own-student views and summaries.
- Fees: course fee schedules with paise precision and installment validation, enrollment-specific snapshots, append-only receipt ledger, idempotency keys, atomic overpayment checks, Owner reports, assigned-batch Teacher payment entry, and Student-owned fee views.
- Learning: private local uploads with random storage IDs, PDF/JPEG/PNG/WebP signature checks, access-checked downloads, scoped study materials, assignments, submissions, grading, and feedback.
- MCQ tests: scheduled publication, duration/attempt limits, persisted/resumable student attempts, server-side scoring, answer-key exclusion from student responses, expiry handling, and result release.
- Role-specific Phase 2 dashboard metrics and navigation for Owner, Teacher, and Student. Admin has no Phase 2 UI access, API access, or financial metrics.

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

- Phase 2 backend tests: **8 passed, 0 failed**. Real MongoDB Phase 2 acceptance suite: **1 passed, 0 failed** against a fresh database named `vci_phase2_acceptance_*`.
- Phase 2 real-database checks covered Owner/Admin/Teacher/Student logins, attendance duplication/correction/scope, fee schedules/payments/receipts/overpayment protection, private file upload/download and invalid file rejection, assignment submission/grading, MCQ answer privacy/attempt/retake behavior, and role-filtered dashboard metrics.
- Phase 2 client production build and changed-server syntax checks: **passed**. Dependency audits: **0 vulnerabilities** reported for client and server.
- Browser smoke checks loaded all four role dashboards and the Owner/Teacher/Student Phase 2 pages against persisted records; Admin Phase 2 navigation/direct-route access was denied. Owner desktop and Teacher/Student mobile screenshots were captured; the 390px mobile check showed no horizontal overflow. A React StrictMode duplicate refresh-request issue found during hard reload was fixed and re-verified.

See [docs/PHASE_1_COMPLETION_REPORT.md](docs/PHASE_1_COMPLETION_REPORT.md) for Phase 1 evidence and [docs/PHASE_2_COMPLETION_REPORT.md](docs/PHASE_2_COMPLETION_REPORT.md) for Phase 2 coverage, security boundaries, and remaining configuration.

## Pending configuration and release work

- Configure a trusted HTTPS password-reset delivery service. Production password recovery returns `503` until this is configured; development reset-token behavior is only for local testing.
- Configure Cloudinary if institute image uploads are required.
- Configure a private persistent `UPLOAD_DIR` before production use; the default is local development storage. Only PDF/JPEG/PNG/WebP are accepted. No external document-storage provider is configured.
- Before release, set production secrets, HTTPS/secure cookies, exact client origins and trusted proxy hops, managed MongoDB TLS/network restrictions/least-privilege credentials/backups, and complete deployment review with the institute.

## Review notes

- Acceptance used temporary random JWT secrets and disposable test accounts in isolated databases. The temporary local environment file and test databases are not release configuration.
- Phase 2 acceptance used a new uniquely named `vci_phase2_acceptance_*` local database and retained its fixture records. No default `test` database was used, reset, or modified. The acceptance script intentionally does not drop its database; use a different unique database name for later runs.
- One initial seed attempt used a temporary URI without an explicit database name and reached MongoDB's default `test` database. Its index build failed on pre-existing duplicate null `loginId` values before creating an Owner. No Owner record was inserted there; the failed initialization may have attempted index changes, and that database was not inspected or intentionally cleaned. All passing acceptance evidence came from separately named, empty `vci_phase1_acceptance_*` databases.
- Initial acceptance runs also caught a session-token implementation error, an imprecise session test assertion, and mobile horizontal overflow; each was corrected and the final full acceptance run passed.

## Next approved tasks

- Complete the pending production provider and deployment configuration before release.
- Do not begin Phase 3 without explicit approval.
