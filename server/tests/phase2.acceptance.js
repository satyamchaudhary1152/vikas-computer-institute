import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Subject from '../models/Subject.js';
import Batch from '../models/Batch.js';
import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import Session from '../models/Session.js';
import AuditLog from '../models/AuditLog.js';
import Attendance from '../models/Attendance.js';
import FeeStructure from '../models/FeeStructure.js';
import FeeAccount from '../models/FeeAccount.js';
import StudyMaterial from '../models/StudyMaterial.js';
import Assignment from '../models/Assignment.js';
import AssignmentSubmission from '../models/AssignmentSubmission.js';
import McqTest from '../models/McqTest.js';
import TestAttempt from '../models/TestAttempt.js';
import { connectDatabase } from '../config/db.js';

if (!process.env.JWT_ACCESS_SECRET) process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
if (!process.env.JWT_REFRESH_SECRET) process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
const ownsUploadDirectory = !process.env.UPLOAD_DIR;
if (ownsUploadDirectory) process.env.UPLOAD_DIR = path.join(os.tmpdir(), `vci-phase2-${randomUUID()}`);
const uploadDirectory = process.env.UPLOAD_DIR;

const { default: app } = await import('../app.js');
let server;
let baseUrl;
let owner;
let admin;
let teacher;
let unassignedTeacher;
let student;
let unrelatedStudent;
const runId = randomUUID().replace(/-/g, '').slice(0, 12);
const passwords = new Map();

function assertStatus(result, status, message) {
  assert.equal(result.response.status, status, `${message}: ${JSON.stringify(result.payload)}`);
}

async function request(route, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}/api${route}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(form ? { body: form } : {}),
  });
  let payload;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) payload = await response.json();
  else payload = Buffer.from(await response.arrayBuffer());
  return { response, payload };
}

async function createFixtureUser(role) {
  const password = randomBytes(18).toString('base64url');
  const account = await User.create({
    name: `Phase 2 ${role} ${runId}`,
    loginId: `p2.${role}.${runId}.${randomBytes(3).toString('hex')}`,
    password: await bcrypt.hash(password, 10),
    role,
    isActive: true,
    mustChangePassword: false,
  });
  passwords.set(account.loginId, password);
  return account;
}

async function login(account) {
  const result = await request('/auth/login', { method: 'POST', body: { loginId: account.loginId, password: passwords.get(account.loginId) } });
  assertStatus(result, 200, `login as ${account.role}`);
  return { account, token: result.payload.data.accessToken };
}

function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

before(async () => {
  assert.ok(process.env.MONGODB_URI, 'MONGODB_URI must point to a dedicated local acceptance database');
  const uri = new URL(process.env.MONGODB_URI);
  assert.equal(uri.hostname, '127.0.0.1', 'Acceptance tests must use local MongoDB only');
  assert.match(uri.pathname, /^\/vci_phase2_acceptance_[a-z0-9_]+$/i, 'Use a new isolated vci_phase2_acceptance database');
  assert.notEqual(uri.pathname.toLowerCase(), '/test', 'The default MongoDB test database is prohibited');
  await connectDatabase(process.env.MONGODB_URI);
  await Promise.all([
    User.init(), Course.init(), Subject.init(), Batch.init(), Enrollment.init(), TeacherAssignment.init(), Session.init(),
    AuditLog.init(), Attendance.init(), FeeStructure.init(), FeeAccount.init(), StudyMaterial.init(),
    Assignment.init(), AssignmentSubmission.init(), McqTest.init(), TestAttempt.init(),
  ]);
  [owner, admin, teacher, unassignedTeacher, student, unrelatedStudent] = await Promise.all([
    createFixtureUser('owner'), createFixtureUser('admin'), createFixtureUser('teacher'),
    createFixtureUser('teacher'), createFixtureUser('student'), createFixtureUser('student'),
  ]);
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  [owner, admin, teacher, unassignedTeacher, student, unrelatedStudent] = await Promise.all([
    login(owner), login(admin), login(teacher), login(unassignedTeacher), login(student), login(unrelatedStudent),
  ]);
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (mongoose.connection.readyState) await mongoose.disconnect();
  if (ownsUploadDirectory) await rm(uploadDirectory, { recursive: true, force: true });
});

test('Phase 2 records, role boundaries, uploads, payments, assignments, and tests use isolated MongoDB data', { timeout: 120000 }, async () => {
  const ownerToken = owner.token;
  const adminToken = admin.token;
  const teacherToken = teacher.token;
  const outsiderTeacherToken = unassignedTeacher.token;
  const studentToken = student.token;
  const outsiderStudentToken = unrelatedStudent.token;
  const now = new Date();
  const start = new Date(now); start.setUTCDate(start.getUTCDate() - 2);
  const end = new Date(now); end.setUTCDate(end.getUTCDate() + 60);
  const completion = new Date(now); completion.setUTCDate(completion.getUTCDate() + 45);

  const courseResult = await request('/courses', {
    method: 'POST', token: ownerToken,
    body: { name: `Phase 2 Course ${runId}`, duration: 2, durationUnit: 'months' },
  });
  assertStatus(courseResult, 201, 'create real test course');
  const course = courseResult.payload.data;
  const subjectResult = await request('/subjects', {
    method: 'POST', token: ownerToken,
    body: { name: `Phase 2 Subject ${runId}`, courseId: course._id },
  });
  assertStatus(subjectResult, 201, 'create real test subject');
  const subject = subjectResult.payload.data;

  async function createBatch(name) {
    const result = await request('/batches', {
      method: 'POST', token: ownerToken,
      body: {
        name: `${name} ${runId}`, courseId: course._id, startDate: dateOnly(start), endDate: dateOnly(end),
        startTime: '09:00', endTime: '10:00', daysOfWeek: ['mon', 'tue', 'wed', 'thu', 'fri'],
        capacity: 10, status: 'active',
      },
    });
    assertStatus(result, 201, `create ${name}`);
    return result.payload.data;
  }
  const assignedBatch = await createBatch('Assigned Batch');
  const otherBatch = await createBatch('Other Batch');

  async function enroll(user, batch) {
    const result = await request('/enrollments', {
      method: 'POST', token: ownerToken,
      body: {
        studentId: user._id, courseId: course._id, batchId: batch._id,
        courseStartDate: dateOnly(now), expectedCompletionDate: dateOnly(completion),
      },
    });
    assertStatus(result, 201, 'create active enrollment');
    return result.payload.data;
  }
  const enrollment = await enroll(student.account, assignedBatch);
  const unrelatedEnrollment = await enroll(unrelatedStudent.account, otherBatch);
  assert.ok(enrollment._id && unrelatedEnrollment._id);

  const assignmentResult = await request('/teacher-assignments', {
    method: 'POST', token: ownerToken,
    body: { teacherId: teacher.account._id, batchId: assignedBatch._id, subjectId: subject._id },
  });
  assertStatus(assignmentResult, 201, 'assign teacher to batch and subject');

  const adminDashboard = await request('/dashboard', { token: adminToken });
  assertStatus(adminDashboard, 200, 'Admin dashboard');
  assert.equal(adminDashboard.payload.data.phase2, undefined, 'Admin dashboard must not expose Phase 2 financial metrics');
  const restrictedRoutes = [
    { path: '/phase2/fee-structures' }, { path: '/phase2/fee-accounts' }, { path: '/phase2/reports' },
    { path: '/phase2/payments', method: 'POST', body: {} }, { path: '/phase2/attendance' },
    { path: '/phase2/materials' }, { path: '/phase2/assignments' }, { path: '/phase2/tests' },
  ];
  for (const route of restrictedRoutes) {
    const denied = await request(route.path, { method: route.method, body: route.body, token: adminToken });
    assertStatus(denied, 403, `Admin denied ${route.path}`);
  }

  const attendanceDate = dateOnly(now);
  const marked = await request('/phase2/attendance', {
    method: 'POST', token: teacherToken,
    body: { batchId: assignedBatch._id, subjectId: subject._id, studentId: student.account._id, date: attendanceDate, status: 'present' },
  });
  assertStatus(marked, 201, 'teacher records attendance');
  const duplicateAttendance = await request('/phase2/attendance', {
    method: 'POST', token: teacherToken,
    body: { batchId: assignedBatch._id, subjectId: subject._id, studentId: student.account._id, date: attendanceDate, status: 'absent' },
  });
  assertStatus(duplicateAttendance, 409, 'duplicate attendance is rejected');
  const wrongBatchAttendance = await request('/phase2/attendance', {
    method: 'POST', token: outsiderTeacherToken,
    body: { batchId: assignedBatch._id, subjectId: subject._id, studentId: student.account._id, date: attendanceDate, status: 'present' },
  });
  assertStatus(wrongBatchAttendance, 403, 'unassigned teacher cannot mark attendance');
  const wrongBatchList = await request(`/phase2/attendance?batchId=${otherBatch._id}`, { token: teacherToken });
  assertStatus(wrongBatchList, 403, 'teacher cannot list another batch attendance');
  const studentAttendance = await request(`/phase2/attendance?studentId=${unrelatedStudent.account._id}`, { token: studentToken });
  assertStatus(studentAttendance, 403, 'student cannot query another student attendance');
  const correction = await request(`/phase2/attendance/${marked.payload.data._id}`, {
    method: 'PATCH', token: ownerToken, body: { status: 'leave', notes: 'Owner correction' },
  });
  assertStatus(correction, 200, 'Owner corrects attendance');
  assert.ok(await AuditLog.exists({ action: 'attendance.corrected', targetId: marked.payload.data._id }), 'attendance correction is audited');

  const feeStructure = await request('/phase2/fee-structures', {
    method: 'PUT', token: ownerToken,
    body: {
      courseId: course._id, totalAmount: 1000,
      installments: [
        { label: 'First installment', amount: 600, dueDate: dateOnly(end) },
        { label: 'Second installment', amount: 400, dueDate: dateOnly(end) },
      ],
    },
  });
  assertStatus(feeStructure, 200, 'Owner configures course fee schedule');
  const feeAccountResult = await request('/phase2/fee-accounts', {
    method: 'POST', token: ownerToken, body: { enrollmentId: enrollment._id },
  });
  assertStatus(feeAccountResult, 201, 'Owner creates enrollment fee account');
  const feeAccountId = feeAccountResult.payload.data._id;
  const ownFees = await request('/phase2/fee-accounts', { token: studentToken });
  assertStatus(ownFees, 200, 'student views own fees');
  assert.equal(ownFees.payload.data.length, 1);
  const teacherAccounts = await request('/phase2/payment-accounts', { token: teacherToken });
  assertStatus(teacherAccounts, 200, 'teacher sees only payment-entry options');
  assert.equal(teacherAccounts.payload.data.length, 1);
  const paymentRequestKey = randomUUID();
  const payment = await request('/phase2/payments', {
    method: 'POST', token: teacherToken,
    body: { feeAccountId, installmentIndex: 0, amount: 500, method: 'upi', reference: 'phase2-acceptance', requestKey: paymentRequestKey },
  });
  assertStatus(payment, 201, "teacher records assigned student's payment");
  assert.ok(payment.payload.data.receiptNo, 'payment has a receipt number');
  const duplicatePayment = await request('/phase2/payments', {
    method: 'POST', token: teacherToken,
    body: { feeAccountId, installmentIndex: 0, amount: 500, method: 'upi', requestKey: paymentRequestKey },
  });
  assertStatus(duplicatePayment, 409, 'payment idempotency key prevents duplicate charge');
  const overpayment = await request('/phase2/payments', {
    method: 'POST', token: teacherToken,
    body: { feeAccountId, installmentIndex: 0, amount: 101, method: 'cash', requestKey: randomUUID() },
  });
  assertStatus(overpayment, 409, 'payment cannot exceed installment balance');
  const simultaneousPayments = await Promise.all([1, 2].map(() => request('/phase2/payments', {
    method: 'POST', token: teacherToken,
    body: { feeAccountId, installmentIndex: 0, amount: 60, method: 'cash', requestKey: randomUUID() },
  })));
  assert.deepEqual(simultaneousPayments.map((item) => item.response.status).sort(), [201, 409], 'concurrent payments cannot overdraw an installment');
  const teacherReport = await request('/phase2/reports', { token: teacherToken });
  assertStatus(teacherReport, 403, 'teacher cannot access financial reports');
  const feeReport = await request('/phase2/reports', { token: ownerToken });
  assertStatus(feeReport, 200, 'Owner views financial report');
  assert.equal(feeReport.payload.data.totals.paid, 560);

  const materialForm = new FormData();
  materialForm.append('batchId', assignedBatch._id);
  materialForm.append('subjectId', subject._id);
  materialForm.append('title', 'Phase 2 reading material');
  materialForm.append('description', 'Private acceptance document');
  materialForm.append('file', new Blob([Buffer.from('%PDF-1.4\nPhase 2 acceptance file\n%%EOF')], { type: 'application/pdf' }), 'notes.pdf');
  const materialResult = await request('/phase2/materials', { method: 'POST', token: teacherToken, form: materialForm });
  assertStatus(materialResult, 201, 'teacher uploads study material');
  const materials = await request('/phase2/materials', { token: studentToken });
  assertStatus(materials, 200, 'enrolled student lists materials');
  assert.equal(materials.payload.data.length, 1);
  const invalidFileForm = new FormData();
  invalidFileForm.append('batchId', assignedBatch._id);
  invalidFileForm.append('subjectId', subject._id);
  invalidFileForm.append('title', 'Invalid fixture');
  invalidFileForm.append('file', new Blob(['not a PDF'], { type: 'application/pdf' }), 'fake.pdf');
  const invalidUpload = await request('/phase2/materials', { method: 'POST', token: teacherToken, form: invalidFileForm });
  assertStatus(invalidUpload, 400, 'file signature is checked instead of trusting the claimed MIME type');
  const fileDownload = await request(`/phase2/materials/${materialResult.payload.data._id}/file`, { token: studentToken });
  assertStatus(fileDownload, 200, 'student downloads authorized material');
  assert.equal(fileDownload.payload.subarray(0, 5).toString('ascii'), '%PDF-');
  const outsiderDownload = await request(`/phase2/materials/${materialResult.payload.data._id}/file`, { token: outsiderStudentToken });
  assertStatus(outsiderDownload, 403, 'unrelated student cannot download material');

  const assignmentForm = new FormData();
  assignmentForm.append('batchId', assignedBatch._id);
  assignmentForm.append('subjectId', subject._id);
  assignmentForm.append('title', 'Phase 2 practical assignment');
  assignmentForm.append('instructions', 'Upload a short response.');
  assignmentForm.append('dueAt', end.toISOString());
  assignmentForm.append('maxScore', '20');
  assignmentForm.append('status', 'published');
  assignmentForm.append('attachments', new Blob([Buffer.from('%PDF-1.4\nAssignment brief\n%%EOF')], { type: 'application/pdf' }), 'brief.pdf');
  const assignment = await request('/phase2/assignments', { method: 'POST', token: teacherToken, form: assignmentForm });
  assertStatus(assignment, 201, 'teacher creates assignment with private attachment');
  const submissionForm = new FormData();
  submissionForm.append('response', 'Completed using actual database-backed fixture.');
  submissionForm.append('attachments', new Blob([Buffer.from('%PDF-1.4\nStudent work\n%%EOF')], { type: 'application/pdf' }), 'work.pdf');
  const submission = await request(`/phase2/assignments/${assignment.payload.data._id}/submissions`, { method: 'POST', token: studentToken, form: submissionForm });
  assertStatus(submission, 201, 'student submits work with an attachment');
  const crossSubmission = await request(`/phase2/assignments/${assignment.payload.data._id}/submissions`, { method: 'POST', token: outsiderStudentToken, form: new FormData() });
  assertStatus(crossSubmission, 403, 'student outside batch cannot submit work');
  const grade = await request(`/phase2/assignments/${assignment.payload.data._id}/submissions/${submission.payload.data._id}`, {
    method: 'PATCH', token: teacherToken, body: { score: 18, feedback: 'Good work.' },
  });
  assertStatus(grade, 200, 'assigned teacher grades submission');
  assert.equal(grade.payload.data.score, 18);

  const startsAt = new Date(Date.now() - 60 * 1000);
  const endsAt = new Date(Date.now() + 60 * 60 * 1000);
  const mcq = await request('/phase2/tests', {
    method: 'POST', token: teacherToken,
    body: {
      batchId: assignedBatch._id, subjectId: subject._id, title: 'Phase 2 secure quiz',
      startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), durationSeconds: 600,
      maxAttempts: 1, resultsVisible: true, status: 'published',
      questions: [{ prompt: 'Which option is correct?', options: ['A', 'B', 'C'], correctOptionIndex: 1, marks: 5, negativeMarks: 1 }],
    },
  });
  assertStatus(mcq, 201, 'teacher creates server-graded MCQ test');
  assert.equal(mcq.payload.data.questions[0].correctOptionIndex, undefined, 'correct answer is not returned to teachers or students');
  const studentTests = await request('/phase2/tests', { token: studentToken });
  assertStatus(studentTests, 200, 'enrolled student sees published test');
  assert.equal(studentTests.payload.data[0].questions[0].correctOptionIndex, undefined, 'student test list omits answer key');
  const attempt = await request(`/phase2/tests/${mcq.payload.data._id}/attempts`, { method: 'POST', token: studentToken });
  assertStatus(attempt, 201, 'student starts a persisted test attempt');
  const answer = await request(`/phase2/tests/${mcq.payload.data._id}/attempts/${attempt.payload.data.id}/answers`, {
    method: 'PUT', token: studentToken, body: { answers: [{ questionIndex: 0, selectedOptionIndex: 1 }] },
  });
  assertStatus(answer, 200, 'student answer is saved without receiving answer key');
  const resumedAttempt = await request(`/phase2/tests/${mcq.payload.data._id}/attempts/${attempt.payload.data.id}`, { token: studentToken });
  assertStatus(resumedAttempt, 200, 'student can resume a persisted attempt');
  assert.equal(resumedAttempt.payload.data.test.questions[0].correctOptionIndex, undefined);
  const submitted = await request(`/phase2/tests/${mcq.payload.data._id}/attempts/${attempt.payload.data.id}/submit`, { method: 'POST', token: studentToken });
  assertStatus(submitted, 200, 'server submits and grades attempt');
  assert.equal(submitted.payload.data.score, 5);
  const retake = await request(`/phase2/tests/${mcq.payload.data._id}/attempts`, { method: 'POST', token: studentToken });
  assertStatus(retake, 409, 'unauthorized retake is prevented');
  const results = await request(`/phase2/tests/${mcq.payload.data._id}/results`, { token: teacherToken });
  assertStatus(results, 200, 'assigned teacher views test results');
  assert.equal(results.payload.data[0].score, 5);
  const hiddenTest = await request('/phase2/tests', {
    method: 'POST', token: teacherToken,
    body: {
      batchId: assignedBatch._id, subjectId: subject._id, title: 'Phase 2 timed test',
      startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), durationSeconds: 600,
      maxAttempts: 1, resultsVisible: false, status: 'published',
      questions: [{ prompt: 'Timed question?', options: ['Yes', 'No'], correctOptionIndex: 0, marks: 2, negativeMarks: 0 }],
    },
  });
  assertStatus(hiddenTest, 201, 'teacher creates a test with delayed result release');
  const timedAttempt = await request(`/phase2/tests/${hiddenTest.payload.data._id}/attempts`, { method: 'POST', token: studentToken });
  assertStatus(timedAttempt, 201, 'student starts timed test');
  await request(`/phase2/tests/${hiddenTest.payload.data._id}/attempts/${timedAttempt.payload.data.id}/answers`, {
    method: 'PUT', token: studentToken, body: { answers: [{ questionIndex: 0, selectedOptionIndex: 0 }] },
  });
  await TestAttempt.updateOne({ _id: timedAttempt.payload.data.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  const timedOut = await request(`/phase2/tests/${hiddenTest.payload.data._id}/attempts/${timedAttempt.payload.data.id}/submit`, { method: 'POST', token: studentToken });
  assertStatus(timedOut, 200, 'server submits expired attempt');
  assert.equal(timedOut.payload.data.status, 'timed_out');
  assert.equal(timedOut.payload.data.score, undefined, 'score remains hidden before result release');
  const hiddenResults = await request(`/phase2/tests/${hiddenTest.payload.data._id}/results`, { token: studentToken });
  assertStatus(hiddenResults, 403, 'student cannot view unreleased results');
  const release = await request(`/phase2/tests/${hiddenTest.payload.data._id}`, {
    method: 'PATCH', token: ownerToken, body: { resultsVisible: true },
  });
  assertStatus(release, 200, 'Owner releases completed test results');
  const releasedResults = await request(`/phase2/tests/${hiddenTest.payload.data._id}/results`, { token: studentToken });
  assertStatus(releasedResults, 200, 'student views own released results');
  assert.equal(releasedResults.payload.data[0].score, 2);

  const studentDashboard = await request('/dashboard', { token: studentToken });
  assertStatus(studentDashboard, 200, 'student dashboard loads Phase 2 summaries');
  assert.equal(studentDashboard.payload.data.phase2.feeBalance, 440);
  const teacherDashboard = await request('/dashboard', { token: teacherToken });
  assertStatus(teacherDashboard, 200, 'teacher dashboard loads assigned Phase 2 summaries');
  assert.equal(teacherDashboard.payload.data.phase2.fees, undefined, 'teacher dashboard does not expose financial summaries');
  const ownerDashboard = await request('/dashboard', { token: ownerToken });
  assertStatus(ownerDashboard, 200, 'Owner dashboard includes Phase 2 totals');
  assert.equal(ownerDashboard.payload.data.phase2.fees.paid, 560);
  assert.ok(await Attendance.exists({ studentId: student.account._id, batchId: assignedBatch._id }));
  assert.ok(await FeeAccount.exists({ _id: feeAccountId, 'payments.receiptNo': payment.payload.data.receiptNo }));
  assert.ok(await StudyMaterial.exists({ _id: materialResult.payload.data._id }));
  assert.ok(await AssignmentSubmission.exists({ _id: submission.payload.data._id, score: 18 }));
  assert.ok(await TestAttempt.exists({ _id: attempt.payload.data.id, score: 5 }));
  console.info(`Phase 2 acceptance passed against isolated MongoDB ${new URL(process.env.MONGODB_URI).pathname}; fixture records are intentionally retained and no database was reset.`);
});
