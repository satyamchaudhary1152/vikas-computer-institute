# API documentation

Base path: `/api`. JSON success responses use `{ "success": true, "data": ..., "meta"?: ... }`. Errors use `{ "success": false, "error": "...", "details"?: ... }`. Authenticated requests send `Authorization: Bearer <access-token>`; refresh credentials are cookie-only.

## Auth (`/auth`)

| Method/path | Access | Purpose |
|---|---|---|
| `POST /auth/login` | Public, rate-limited | Accept `loginId`, `password`; returns user + short-lived access token and sets refresh cookie. |
| `POST /auth/refresh` | Refresh cookie | Validate and rotate current session; returns new access token. |
| `POST /auth/logout` | Public; refresh cookie and/or bearer access token | Revoke the current session and clear cookie. |
| `POST /auth/forgot-password` | Public, rate-limited | Start reset delivery; generic response; in development only, returns a one-time reset token for local testing. Production requires an HTTPS delivery endpoint. |
| `POST /auth/reset-password` | Public token, rate-limited | Accept `{ token, password }`; single-use token; revokes sessions. |
| `POST /auth/change-password` | Any authenticated role | Accept `{ currentPassword, password }`; revokes existing sessions. |
| `GET /auth/me` | Any authenticated role | Return current user identity. |
| `GET /auth/sessions` | Any authenticated role | List active sessions without refresh hashes. |

Password creation/reset requires at least 12 characters and no more than 72 UTF-8 bytes (bcrypt limit).

## Management

| Method/path | Access | Purpose |
|---|---|---|
| `GET /dashboard` | Any authenticated role | Role-filtered aggregate/dashboard data; no attendance or fee fields. |
| `GET /users` | Owner, Admin | Paginated/searchable credential summary. Admin sees only student/teacher accounts. |
| `POST /users` | Owner, Admin | Create Student/Teacher account; only Owner may create Admin. Accepts optional profile fields. Password is temporary and requires change. |
| `PATCH /users/:userId` | Owner, Admin | Update name/login ID, profile fields, or activation state. Admin cannot alter Admin/Owner accounts. |
| `POST /users/:userId/reset-password` | Owner, Admin | Issue one-time reset token (shown once); Admin may only reset Student/Teacher. |
| `GET /courses`, `GET /courses/:courseId` | Owner | Search/list and view course catalog. |
| `POST /courses`, `PATCH /courses/:courseId`, `DELETE /courses/:courseId` | Owner | Course CRUD; hard delete is refused while referenced. |
| `GET/POST /subjects`, `PATCH/DELETE /subjects/:subjectId` | Owner | Subject CRUD linked to a course; hard delete refused while assignment history exists. |
| `GET/POST /batches`, `PATCH/DELETE /batches/:batchId` | Owner | Batch CRUD with date, time, course, and capacity checks; hard delete refused while referenced. |
| `GET/POST /enrollments`, `PATCH /enrollments/:enrollmentId` | Owner | Student admission/enrollment and lifecycle status. Capacity/course/date constraints enforced. |
| `GET/POST /teacher-assignments`, `PATCH /teacher-assignments/:assignmentId` | Owner | Teacher-to-batch/subject assignment and deactivation. |
| `GET /students/:studentId` | Owner, assigned Teacher, that Student | Record-scoped profile and enrollment history. |
| `PATCH /students/:studentId/profile` | Owner | Create/update student profile. |
| `GET /teachers/:teacherId` | Owner, that Teacher, Student assigned to that teacher | Teacher profile and assigned subjects/batches. |
| `PATCH /teachers/:teacherId/profile` | Owner | Create/update teacher profile. |
| `GET /my-record` | Any authenticated role | Current user's own learner/teacher record, or basic identity for staff. |
| `GET /teacher/batches`, `GET /teacher/students` | Teacher | Only the authenticated teacher's active assignments and current enrolled students. |
| `GET/POST /announcements`, `PATCH/DELETE /announcements/:announcementId` | Read: all roles (students/teachers published only); write: Owner/Admin | Manage institute announcements and publication state. |
| `GET /website-content`, `PUT /website-content/:key` | Owner, Admin | Read/update allowlisted homepage headline/description, admissions notice, and about introduction. |
| `GET/PUT /institute/settings` | Owner | Read/update allowlisted institute profile/branding settings. |
| `GET /audit-logs` | Owner | Paginated administrative audit history. |
| `POST /media/sign-upload` | Owner, Admin | Get short-lived signed Cloudinary image parameters for `profiles` or `branding`; returns `503` if Cloudinary is not configured. |
| `GET /health` | Public | API health status. |

List endpoints accept `page` (default 1), `limit` (default 20, max 100), and supported `search`, `role`, `status`, or relation filters. All body inputs are validated. Unsupported routes return 404.

## Delivery integrations

Production password recovery posts `{ loginId, token, expiresInMinutes }` to `PASSWORD_RESET_DELIVERY_URL` with an optional bearer credential. Configure only a trusted HTTPS endpoint. The receiver is responsible for sending instructions to a verified account holder and must not log or disclose tokens.
