# Role permissions

Authorization is enforced by server middleware and handlers; client navigation is not the security boundary.

| Capability | Owner | Admin | Teacher | Student |
|---|---:|---:|---:|---:|
| Unified sign-in and own profile | Yes | Yes | Yes | Yes |
| Create/manage student and teacher credentials; activate/deactivate; issue reset token | Yes | Yes | No | No |
| Create Admin credentials | Yes | No | No | No |
| Manage courses, subjects, batches, admissions/enrollment | Yes | No | No | No |
| Assign teacher to batch/subject | Yes | No | No | No |
| Manage institute settings and view audit history | Yes | No | No | No |
| Manage announcements and approved homepage/about text | Yes | Yes | No | No |
| Target announcements to roles/batches | Yes | Teachers/Students only | No | No |
| Read and manage own notification preferences/devices | Yes | Yes | Yes | Yes |
| View external notification delivery status / run fee reminders | Yes | No | No | No |
| View assigned batch/subject/student data | All institute data | Credential summaries only | Assigned batches only | Own enrollment only |
| Read another student's private profile | Yes | No | Only when enrolled in an assigned batch | No |
| View another teacher's private profile | Yes | No | No | Only teachers assigned to own current batch (limited relationship scope) |
| Attendance read/correct all records | Yes | No | Assigned batches/subjects | Own records only |
| Attendance mark/edit | Correct all records | No | Assigned batches/subjects | No |
| Fee schedules, accounts, and financial reports | Yes | No | No reports; payment entry only for assigned-batch students | Own fee account/receipts |
| Study materials | Manage all | No | Upload/read assigned batches | Read enrolled batches |
| Assignments | Oversight, status, review | No | Create/review assigned batches | Submit/view own feedback |
| MCQ tests and results | Oversight, status, result release | No | Create/manage assigned tests and review results | Take/resume own attempts; view own released results |
| Phase 2 dashboard summaries | Institute totals | No Phase 2 data | Assigned academic summaries only; no financial summaries | Own attendance/fees/learning summaries |

## Record-scope rules

- Admin account search returns basic name/login/role/active state, not private profiles or Owner-only academic/institute reports.
- Teacher roster queries derive batch IDs from that authenticated teacher's active assignments. A direct student-record lookup is rejected unless the student is actively enrolled in one of those batches.
- Students can query their own record; a different student ID returns `403`.
- Public routes do not permit account creation. The first Owner is created only by the explicit seed command.
- Role is immutable after account creation; users cannot change their own role through profile or credential endpoints.
- Phase 2 routes independently enforce the role and record scope; hiding navigation is not relied on for authorization.
- Teacher payment-entry options are limited to active enrollment fee accounts in currently assigned batches. Teachers cannot query organization-wide fee reports or another batch's payment records.
- Payment records have no update/delete endpoint. Every payment receives a receipt number and idempotency key; balance checks are atomic within its fee account.
- Private file keys are not public URLs. Each material, assignment attachment, and submission attachment download verifies the requesting user's role and batch/enrollment relationship.
- A Student's attendance, fee account, submission, and MCQ attempt queries are bound to that Student's authenticated ID.
- Notification inbox, read state, preferences, and push-device routes are always scoped to the authenticated user. Owners alone can view aggregate delivery status or enqueue a manual reminder run; Admin cannot access either action.
- Announcement targeting is enforced on both announcement reads and notification recipient selection. Optional batch targeting uses current active teacher assignments and active student enrollments; an account outside those relationships receives no scoped notice.
- External notifications recheck account activation, muted category, channel switch, and SMS/WhatsApp consent at delivery time. Push lock-screen content is generic; revoking a device clears its encrypted token material.
