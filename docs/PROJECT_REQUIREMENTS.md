# Project requirements — Phases 1–3

## Product

Vikas Computer Institute Management System, responsive web application for one institute branch. Institute content follows the official site at <https://vikascomputerinstitute.in/>. Main local assets are in `client/public/assets/` and institute contact/leadership configuration is centralized in `client/src/config/institute.js`.

## Platform

- Client: React, Vite, JavaScript, Tailwind CSS, React Router, Axios, Lucide.
- Server: Node.js, Express, MongoDB, Mongoose, JWT, bcryptjs, Zod, Helmet, Express Rate Limit, Multer, Firebase Admin for optional FCM delivery.
- Notifications: persisted in-app inbox/SSE, user preferences and consent, encrypted device tokens, bounded provider retries, optional FCM/SMS/WhatsApp adapters, and fee reminders.
- Installability: static-only PWA service worker and Capacitor Android scaffold with native push-notifications plugin.
- Optional image storage: Cloudinary signed uploads.
- Client/server stay separate; the Android wrapper uses the configured institute app ID and requires a separately configured HTTPS API origin.

## Roles

Owner has institute-wide control. Admin manages student/teacher credentials and announcements but cannot create or change roles, configure courses/batches, assign teachers, or access Owner reports. Teacher views only assigned batches and their enrolled students. Student views only their own record and current enrollment/assigned teachers. Every restriction is enforced in API middleware and resource checks.

## Phase 1 functionality

- Unified login, logout, access/refresh tokens, sessions, password hashing/change/reset, activation checks, rate limits, and secure Owner seed.
- Course, subject, batch/schedule, teacher assignment, student profile/admission, enrollment, institute settings, credentials, announcements, and allowlisted website-content management.
- Role-specific dashboards with persisted Phase 1 information.
- Responsive navigation, theme choice, accessible form/table states, and server-side validation.
- Required project references and completion report.

## Phase 2 functionality

- Persistent attendance marking/correction and scoped summaries.
- Course fee schedules, enrollment fee snapshots, append-only payment receipts, balances, and Owner reports.
- Private study material and assignment/submission attachments, assignment review and grading.
- Scheduled MCQ tests, persisted attempts, server-side grading, availability and result controls.
- Role-specific Phase 2 dashboards; Admin is excluded from all Phase 2 data and finance.

## Approved Phase 3 functionality

- Audience-targeted announcements and idempotent notifications for admissions, fee payments/reminders, published assignments/tests, and announcements.
- User-scoped inbox, read state, SSE live updates with polling fallback, channel preferences, muted categories, and explicit SMS/WhatsApp opt-in.
- AES-256-GCM encrypted push tokens, active-token uniqueness, per-account device revocation, provider preference rechecks, and transient retry handling.
- FCM, HTTPS SMS gateway, and official WhatsApp Graph API adapters, all disabled by default and gated to explicit production configuration.
- PWA manifest, static-only cache, offline fallback, update prompt, and Capacitor Android source scaffold with app ID `in.vikascomputerinstitute.app`.

## Out of scope

Phase 4+, public deployment, sending real external messages during acceptance, and a signed/release APK. Production provider credentials, Firebase application setup, Android SDK installation, and a production API domain remain operator configuration.

## Public branding sources

The institute logo and founder/director portraits are downloaded from the public institute website's image CDN and stored locally. Public information discovered during setup included contact email `vci525354@gmail.com`, phone numbers `8052290570` and `6306434825`, and the Mau Nankar head-office address in the client configuration. Course examples visible on the public listing include PGDCA, ADCA, and DCA; the application starts with an empty editable catalog rather than inventing database records.
