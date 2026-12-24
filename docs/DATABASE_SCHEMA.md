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
| `Announcement` | Title/body, publication state, `createdBy → User`. |
| `WebsiteContent` | Allowlisted unique homepage/about content key, text value, publication state, `updatedBy → User`. |
| `AuditLog` | Actor, administrative action, target type/ID, limited metadata, IP address. |

## Relationship and input invariants

- Only active student/teacher accounts can be admitted/assigned.
- An enrollment's batch must belong to its selected active course; enrollment dates must fit the batch; active enrollments cannot exceed batch capacity.
- An assignment's subject and batch must share a course; inactive/completed batches and inactive subjects cannot receive new assignments.
- Referenced courses, subjects, and batches cannot be hard-deleted; deactivate them instead. Historical enrollments/assignments remain.
- API validation enforces date order, time order, enumerations, bounded text, and valid object IDs.
- MongoDB unique indexes are the final duplicate guard; duplicate key errors return `409`.
