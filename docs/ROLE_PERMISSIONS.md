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
| View assigned batch/subject/student data | All institute data | Credential summaries only | Assigned batches only | Own enrollment only |
| Read another student's private profile | Yes | No | Only when enrolled in an assigned batch | No |
| View another teacher's private profile | Yes | No | No | Only teachers assigned to own current batch (limited relationship scope) |
| Financial/attendance/Phase 2 modules | Not implemented | Not implemented | Not implemented | Not implemented |

## Record-scope rules

- Admin account search returns basic name/login/role/active state, not private profiles or Owner-only academic/institute reports.
- Teacher roster queries derive batch IDs from that authenticated teacher's active assignments. A direct student-record lookup is rejected unless the student is actively enrolled in one of those batches.
- Students can query their own record; a different student ID returns `403`.
- Public routes do not permit account creation. The first Owner is created only by the explicit seed command.
- Role is immutable after account creation; users cannot change their own role through profile or credential endpoints.
