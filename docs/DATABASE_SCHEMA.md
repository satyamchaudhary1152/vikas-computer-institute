# Database schema

All model IDs use MongoDB ObjectIds. Mongoose timestamps provide `createdAt` and `updatedAt` unless otherwise noted. API responses never expose password or credential hashes.

| Model | Main fields and constraints |
|---|---|
| `User` | `name`, unique normalized `loginId`, bcrypt `password` (not selected by default), immutable `role` (`owner/admin/teacher/student`), `isActive`, `mustChangePassword`, `lastLogin`. |
| `StudentProfile` | Unique `userId → User`, phone, email, address, date of birth, gender, admission date, profile image URL. |
| `TeacherProfile` | Unique `userId → User`, phone, email, address, qualification, joining date, profile image URL. |
| `Course` | Case-insensitive unique `name`, description, positive duration + unit, status, `createdBy → User`. |
| `Subject` | Case-insensitive unique `(name, courseId)`, `courseId → Course`, description, optional duration, status. |
| `Batch` | Case-insensitive unique `(name, courseId)`, `courseId → Course`, start/end dates and times, weekdays, capacity, lifecycle status. |
| `Enrollment` | `studentId → User`, `courseId → Course`, `batchId → Batch`, admission/course dates, status; unique `(studentId, courseId, batchId)`. |
| `TeacherAssignment` | `teacherId → User`, `batchId → Batch`, `subjectId → Subject`, assignment date/status; unique `(teacherId, batchId, subjectId)`. |
| `Session` | `userId → User`, refresh-token hash (not selected by default), device information, expiry/last-active/revocation timestamps; TTL expiry index. |
| `PasswordReset` | `userId → User`, unique token hash (not selected by default), expiry, single-use timestamp, optional `createdBy → User`; TTL expiry index. |
| `InstituteSetting` | Unique immutable key, setting value, `updatedBy → User`. |
| `Announcement` | Title/body, publication state, target roles, optional target batch IDs, notification version, `createdBy → User`. |
| `WebsiteContent` | Allowlisted unique homepage/about content key, text value, publication state, `updatedBy → User`. |
| `AuditLog` | Actor, administrative action, target type/ID, limited metadata, IP address. |
| `Attendance` | Student, batch, subject, UTC calendar date, present/absent/leave status, notes, marker; unique `(studentId, batchId, subjectId, date)`. |
| `FeeStructure` | Unique course, total amount in integer paise, installment schedule in paise, updater; schedule sum must equal total. |
| `FeeAccount` | Unique active enrollment snapshot, student/course/batch, total and installments in paise, append-only embedded payments with unique receipt number and request key. |
| `StudyMaterial` | Batch/subject, title/description, private file metadata/storage key, active/archived state, uploader. |
| `Assignment` | Batch/subject, instructions, deadline, maximum score, lifecycle state, private attachment metadata, creator. |
| `AssignmentSubmission` | Assignment/student, response and private attachments, submitted timestamp, optional bounded score/feedback and reviewer; unique `(assignmentId, studentId)`. |
| `McqTest` | Batch/subject, availability window, duration, attempt limit, result visibility/state, questions/options and private answer key. |
| `TestAttempt` | Test/student, attempt number, start/expiry/submission timestamps, saved option indexes, server-calculated score and counts; unique `(testId, studentId, attemptNumber)`. |
| `Notification` | Recipient, idempotency `eventKey`, category, channel, title/body/data, read timestamp, external delivery status/attempt/backoff fields, provider message ID, and redacted error code; unique `(recipientId, eventKey, channel)`. |
| `NotificationPreference` | Unique `userId → User`, in-app/push/SMS/WhatsApp switches, explicit SMS/WhatsApp opt-in flags, muted categories. |
| `PushDevice` | `userId → User`, platform/device key, active-token hash, encrypted token/IV/auth tag, registration/disable timestamps; unique `(userId, platform, deviceKey)` and unique token hash for active devices only. Revocation clears token material. |

## Relationship and input invariants

- Only active student/teacher accounts can be admitted/assigned.
- An enrollment's batch must belong to its selected active course; enrollment dates must fit the batch; active enrollments cannot exceed batch capacity.
- An assignment's subject and batch must share a course; inactive/completed batches and inactive subjects cannot receive new assignments.
- Referenced courses, subjects, and batches cannot be hard-deleted; deactivate them instead. Historical enrollments/assignments remain.
- API validation enforces date order, time order, enumerations, bounded text, and valid object IDs.
- MongoDB unique indexes are the final duplicate guard; duplicate key errors return `409`.
- Attendance is unique per student, batch, subject, and UTC date. Teacher queries and writes require an active matching assignment and active student enrollment.
- Fee accounts snapshot fee schedules so later course pricing changes do not rewrite existing balances. Payments are append-only embedded ledger entries; atomic conditional updates enforce account and installment balance limits without requiring a replica set.
- Uploaded files are stored outside static serving, addressed by random storage keys, bounded in size, and checked by content signature. Downloads pass through role and record-scope authorization.
- MCQ answer keys stay in the test document and are removed from every student-facing representation; attempts persist and are graded server-side. Expiry is enforced by server endpoints, with the client submitting automatically when its countdown reaches zero.
