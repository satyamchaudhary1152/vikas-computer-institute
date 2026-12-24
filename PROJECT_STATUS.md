# Project status

**Current phase:** Phase 3 — Notifications, PWA, and Android preparation

**Phase 3 implementation:** Complete for the approved scope. Local database-backed acceptance passed. Production provider delivery and Android APK/device acceptance remain blocked on operator configuration and platform prerequisites.

**Phase 1 acceptance:** Passed against an isolated local MongoDB database on 2026-12-24.

**Phase 2 acceptance:** Passed against a dedicated local MongoDB database on 2026-12-24.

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
- Phase 3 audience-targeted announcements and user-scoped in-app notifications, SSE, polling fallback, channel preferences, explicit messaging consent, encrypted push-device tokens, bounded delivery retries, and scheduled fee reminders.
- Optional FCM, HTTPS SMS gateway, and official WhatsApp Graph API adapters, gated to production and `NOTIFICATION_DELIVERY_ENABLED=true`; no provider credentials are configured and no live messages were sent.
- Static-only PWA shell caching, offline fallback, update prompt, and Capacitor 7 Android scaffold for `in.vikascomputerinstitute.app`.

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
- Phase 3 isolated local MongoDB acceptance suite: **1 passed, 0 failed** using a fresh `vci_phase3_acceptance_*` database. It exercised persisted announcement audience scoping, Admin restrictions, notification deduplication/read ownership, encrypted push-token registration/revocation/reuse, a test-adapter retry, and authenticated SSE. The suite cleaned up only its own records. No external provider was contacted.
- Backend suite: **8 passed, 0 failed**. Server JavaScript syntax: **60 files parsed**.
- Client production build, including bundled `dist/sw.js`: **passed**. Client and server production dependency audits: **0 vulnerabilities reported**.
- Browser acceptance previously verified Owner inbox/preferences and announcement targeting against persisted isolated MongoDB records; PWA worker activation, offline fallback, no caching of API/protected routes, and the 390px mobile notification popover without horizontal overflow.
- Desktop and corrected 390px mobile workflow screenshots were captured and shown in the session; they were not saved into the repository.
- Capacitor Android sync previously passed with the v7-compatible scaffold. **No APK or real-device test was completed**: Android SDK, `adb`, and system Gradle are unavailable in this environment.

See [docs/PHASE_1_COMPLETION_REPORT.md](docs/PHASE_1_COMPLETION_REPORT.md), [docs/PHASE_2_COMPLETION_REPORT.md](docs/PHASE_2_COMPLETION_REPORT.md), and [docs/PHASE_3_COMPLETION_REPORT.md](docs/PHASE_3_COMPLETION_REPORT.md) for acceptance evidence, security boundaries, and remaining configuration.

## Pending configuration and release work

- Configure a trusted HTTPS password-reset delivery service. Production password recovery returns `503` until this is configured; development reset-token behavior is only for local testing.
- Configure Cloudinary if institute image uploads are required.
- Configure a private persistent `UPLOAD_DIR` before production use; the default is local development storage. Only PDF/JPEG/PNG/WebP are accepted. No external document-storage provider is configured.
- For external notifications, configure and validate the server-side FCM, HTTPS SMS, and/or WhatsApp provider credentials, approved WhatsApp templates, verified recipient phone data, explicit user consent, and owner release approval. Keep `NOTIFICATION_DELIVERY_ENABLED=false` until then.
- Web push requires Firebase web/VAPID configuration; Android push additionally requires a Firebase Android app and local ignored `google-services.json`. Neither is configured.
- Android APK/device acceptance requires Android Studio, Android SDK Platform 35/build tools, `adb`, and a reachable HTTPS API origin.
- Before release, set production secrets, HTTPS/secure cookies, exact client origins and trusted proxy hops, managed MongoDB TLS/network restrictions/least-privilege credentials/backups, and complete deployment review with the institute.

## Review notes

- Acceptance used temporary random JWT secrets and disposable test accounts in isolated databases. The temporary local environment file and test databases are not release configuration.
- Phase 2 acceptance used a new uniquely named `vci_phase2_acceptance_*` local database and retained its fixture records. No default `test` database was used, reset, or modified. The acceptance script intentionally does not drop its database; use a different unique database name for later runs.
- The prior isolated Phase 3 browser visual-test database still contains its earlier test account/records. It was left untouched; no existing or retained database data was changed during the final acceptance rerun.
- One initial seed attempt used a temporary URI without an explicit database name and reached MongoDB's default `test` database. Its index build failed on pre-existing duplicate null `loginId` values before creating an Owner. No Owner record was inserted there; the failed initialization may have attempted index changes, and that database was not inspected or intentionally cleaned. All passing acceptance evidence came from separately named, empty `vci_phase1_acceptance_*` databases.
- Initial acceptance runs also caught a session-token implementation error, an imprecise session test assertion, and mobile horizontal overflow; each was corrected and the final full acceptance run passed.

## Next approved tasks

- Complete pending provider, Android, and production deployment configuration before release; see [docs/NOTIFICATION_INTEGRATION.md](docs/NOTIFICATION_INTEGRATION.md), [docs/ANDROID_SETUP.md](docs/ANDROID_SETUP.md), and [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md).
- Do not begin Phase 4 or deploy publicly without explicit approval.
