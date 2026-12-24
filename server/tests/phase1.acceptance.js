import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import { connectDatabase } from '../config/db.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Subject from '../models/Subject.js';
import Batch from '../models/Batch.js';
import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import Session from '../models/Session.js';
import { hashToken } from '../utils/tokens.js';

let server;
let baseUrl;
const temporaryPassword = process.env.ACCEPTANCE_TEMP_PASSWORD;
const changedPassword = process.env.ACCEPTANCE_CHANGED_PASSWORD;
const resetPassword = process.env.ACCEPTANCE_RESET_PASSWORD;
const ownerLoginId = process.env.OWNER_LOGIN_ID;

function assertStatus(result, expected, message) {
  assert.equal(result.response.status, expected, `${message}: ${JSON.stringify(result.payload)}`);
}

async function request(path, { method = 'GET', token, cookie, body, clientIp } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (clientIp) headers['x-forwarded-for'] = clientIp;
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const setCookie = response.headers.getSetCookie().find((value) => value.startsWith('vci_refresh='));
  return {
    response,
    payload,
    cookie: setCookie ? setCookie.split(';')[0] : undefined,
  };
}

async function login(loginId, password, clientIp) {
  const result = await request('/auth/login', { method: 'POST', body: { loginId, password }, clientIp });
  assertStatus(result, 200, `login ${loginId}`);
  return {
    token: result.payload.data.accessToken,
    cookie: result.cookie,
    user: result.payload.data.user,
  };
}

async function createUser(ownerToken, role, loginId, name, profile) {
  const result = await request('/users', {
    method: 'POST',
    token: ownerToken,
    body: { name, loginId, password: temporaryPassword, role, profile },
  });
  assertStatus(result, 201, `create ${role}`);
  return result.payload.data;
}

function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

before(async () => {
  assert.ok(process.env.MONGODB_URI, 'MONGODB_URI is required for real acceptance tests');
  const connectionUrl = new URL(process.env.MONGODB_URI);
  assert.equal(connectionUrl.hostname, '127.0.0.1', 'Acceptance tests must use local MongoDB only');
  assert.match(connectionUrl.pathname, /^\/vci_phase1_acceptance_[a-z0-9_]+$/i, 'Use a dedicated vci_phase1_acceptance database');
  assert.ok(ownerLoginId && process.env.OWNER_INITIAL_PASSWORD, 'Seeded Owner credentials are required');
  assert.ok(temporaryPassword && changedPassword && resetPassword, 'Acceptance test passwords are required');
  await connectDatabase();
  await Promise.all([
    User.init(), Course.init(), Subject.init(), Batch.init(), Enrollment.init(),
    TeacherAssignment.init(), Session.init(),
  ]);
  assert.ok(await User.exists({ role: 'owner', loginId: ownerLoginId.toLowerCase() }), 'Run the Owner seed process before acceptance tests');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  if (mongoose.connection.readyState) await mongoose.disconnect();
});

test('Phase 1 workflows against a real local MongoDB database', { timeout: 120000 }, async () => {
  const runId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ownerInitial = await login(ownerLoginId, process.env.OWNER_INITIAL_PASSWORD, '192.0.2.10');
  assert.equal(ownerInitial.user.role, 'owner');
  assert.equal(ownerInitial.user.mustChangePassword, true);

  let result = await request('/dashboard', { token: ownerInitial.token });
  assertStatus(result, 403, 'temporary Owner credentials cannot access management APIs');
  result = await request('/auth/change-password', {
    method: 'POST',
    token: ownerInitial.token,
    body: { currentPassword: process.env.OWNER_INITIAL_PASSWORD, password: changedPassword },
  });
  assertStatus(result, 200, 'Owner changes seeded password');
  result = await request('/auth/me', { token: ownerInitial.token });
  assertStatus(result, 401, 'password change immediately revokes the old access session');

  const owner = await login(ownerLoginId, changedPassword, '192.0.2.11');
  result = await request('/dashboard', { token: owner.token });
  assertStatus(result, 200, 'Owner dashboard');
  assert.equal(result.payload.data.role, 'owner');

  const suffix = `acceptance_${runId}`;
  const admin = await createUser(owner.token, 'admin', `admin.${suffix}`, 'Acceptance Admin');
  const teacher = await createUser(owner.token, 'teacher', `teacher.${suffix}`, 'Acceptance Teacher', {
    phone: '8000000001',
    email: `teacher.${runId}@example.test`,
    qualification: 'Test qualification',
  });
  const student = await createUser(owner.token, 'student', `student.${suffix}`, 'Acceptance Student', {
    phone: '8000000002',
    email: `student.${runId}@example.test`,
    gender: 'prefer_not_to_say',
  });
  const unrelatedStudent = await createUser(owner.token, 'student', `other.${suffix}`, 'Unassigned Student');
  assert.ok(admin._id && teacher._id && student._id && unrelatedStudent._id);

  const roleUsers = [
    { record: admin, ip: '192.0.2.20' },
    { record: teacher, ip: '192.0.2.30' },
    { record: student, ip: '192.0.2.40' },
    { record: unrelatedStudent, ip: '192.0.2.41' },
  ];
  const sessions = new Map();
  for (const { record, ip } of roleUsers) {
    const temporary = await login(record.loginId, temporaryPassword, ip);
    assert.equal(temporary.user.mustChangePassword, true);
    result = await request('/dashboard', { token: temporary.token });
    assertStatus(result, 403, `${record.role} temporary password gate`);
    result = await request('/auth/change-password', {
      method: 'POST',
      token: temporary.token,
      body: { currentPassword: temporaryPassword, password: changedPassword },
    });
    assertStatus(result, 200, `${record.role} password change`);
    result = await request('/auth/me', { token: temporary.token });
    assertStatus(result, 401, `${record.role} old access session revocation`);
    sessions.set(record._id, await login(record.loginId, changedPassword, `${ip.split('.').slice(0, 3).join('.')}.99`));
  }
  const adminSession = sessions.get(admin._id);
  const teacherSession = sessions.get(teacher._id);
  const studentSession = sessions.get(student._id);
  const unrelatedSession = sessions.get(unrelatedStudent._id);

  const courseResult = await request('/courses', {
    method: 'POST',
    token: owner.token,
    body: { name: `Acceptance course ${runId}`, description: 'Created in local MongoDB acceptance test', duration: 3, durationUnit: 'months' },
  });
  assertStatus(courseResult, 201, 'course create');
  const course = courseResult.payload.data;
  result = await request(`/courses/${course._id}`, { method: 'PATCH', token: owner.token, body: { description: 'Updated in MongoDB' } });
  assertStatus(result, 200, 'course update');
  assert.equal(result.payload.data.description, 'Updated in MongoDB');
  result = await request(`/courses?search=${encodeURIComponent(`Acceptance course ${runId}`)}`, { token: owner.token });
  assertStatus(result, 200, 'course list and search');
  assert.ok(result.payload.data.some((item) => item._id === course._id));

  const subjectResult = await request('/subjects', {
    method: 'POST',
    token: owner.token,
    body: { name: `Acceptance subject ${runId}`, description: 'Initial subject', courseId: course._id, duration: 4 },
  });
  assertStatus(subjectResult, 201, 'subject create');
  const subject = subjectResult.payload.data;
  result = await request(`/subjects/${subject._id}`, { method: 'PATCH', token: owner.token, body: { description: 'Updated subject' } });
  assertStatus(result, 200, 'subject update');
  result = await request(`/subjects?search=${encodeURIComponent(`Acceptance subject ${runId}`)}`, { token: owner.token });
  assertStatus(result, 200, 'subject list and search');
  assert.ok(result.payload.data.some((item) => item._id === subject._id));
  const extraSubjectResult = await request('/subjects', {
    method: 'POST',
    token: owner.token,
    body: { name: `Unassigned subject ${runId}`, courseId: course._id },
  });
  assertStatus(extraSubjectResult, 201, 'unassigned subject create');
  const extraSubject = extraSubjectResult.payload.data;

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const end = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
  const expectedCompletion = new Date(today.getTime() + 20 * 24 * 60 * 60 * 1000);
  const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const batchResult = await request('/batches', {
    method: 'POST',
    token: owner.token,
    body: {
      name: `Assigned batch ${runId}`,
      courseId: course._id,
      startDate: dateOnly(start),
      endDate: dateOnly(end),
      startTime: '09:00',
      endTime: '10:00',
      daysOfWeek: [dayKeys[today.getUTCDay()]],
      capacity: 2,
      status: 'active',
    },
  });
  assertStatus(batchResult, 201, 'batch create with a real schedule');
  const batch = batchResult.payload.data;
  result = await request(`/batches/${batch._id}`, { method: 'PATCH', token: owner.token, body: { capacity: 1 } });
  assertStatus(result, 200, 'partial batch update');
  assert.equal(result.payload.data.capacity, 1);

  const unassignedBatchResult = await request('/batches', {
    method: 'POST',
    token: owner.token,
    body: {
      name: `Unassigned batch ${runId}`,
      courseId: course._id,
      startDate: dateOnly(start),
      endDate: dateOnly(end),
      startTime: '11:00',
      endTime: '12:00',
      daysOfWeek: [dayKeys[today.getUTCDay()]],
      capacity: 2,
      status: 'active',
    },
  });
  assertStatus(unassignedBatchResult, 201, 'second batch create');
  const unassignedBatch = unassignedBatchResult.payload.data;
  const extraBatchResult = await request('/batches', {
    method: 'POST',
    token: owner.token,
    body: {
      name: `Disposable batch ${runId}`,
      courseId: course._id,
      startDate: dateOnly(start),
      endDate: dateOnly(end),
      startTime: '13:00',
      endTime: '14:00',
      daysOfWeek: [dayKeys[today.getUTCDay()]],
      capacity: 2,
      status: 'active',
    },
  });
  assertStatus(extraBatchResult, 201, 'disposable batch create');
  const extraBatch = extraBatchResult.payload.data;
  result = await request(`/batches?search=${encodeURIComponent(`Assigned batch ${runId}`)}`, { token: owner.token });
  assertStatus(result, 200, 'batch list and search');
  assert.ok(result.payload.data.some((item) => item._id === batch._id));

  async function enroll(record, targetBatch) {
    return request('/enrollments', {
      method: 'POST',
      token: owner.token,
      body: {
        studentId: record._id,
        courseId: course._id,
        batchId: targetBatch._id,
        courseStartDate: dateOnly(start),
        expectedCompletionDate: dateOnly(expectedCompletion),
      },
    });
  }
  const enrollmentResult = await enroll(student, batch);
  assertStatus(enrollmentResult, 201, 'student enrollment');
  const enrollment = enrollmentResult.payload.data;
  result = await enroll(student, batch);
  assertStatus(result, 409, 'duplicate enrollment is rejected by MongoDB unique index');
  result = await enroll(unrelatedStudent, batch);
  assertStatus(result, 409, 'batch capacity enforced against database records');
  const unrelatedEnrollment = await enroll(unrelatedStudent, unassignedBatch);
  assertStatus(unrelatedEnrollment, 201, 'unrelated student enrolled in a different batch');

  result = await request('/teacher-assignments', {
    method: 'POST',
    token: owner.token,
    body: { teacherId: teacher._id, batchId: batch._id, subjectId: subject._id },
  });
  assertStatus(result, 201, 'teacher assignment create');
  const assignment = result.payload.data;
  result = await request('/teacher-assignments', {
    method: 'POST',
    token: owner.token,
    body: { teacherId: teacher._id, batchId: batch._id, subjectId: subject._id },
  });
  assertStatus(result, 409, 'duplicate assignment is rejected by MongoDB unique index');
  result = await request(`/teacher-assignments/${assignment._id}`, { method: 'PATCH', token: owner.token, body: { status: 'inactive' } });
  assertStatus(result, 200, 'assignment deactivate');
  result = await request('/teacher/batches', { token: teacherSession.token });
  assertStatus(result, 200, 'teacher assignment scope');
  assert.equal(result.payload.data.length, 0);
  result = await request(`/teacher-assignments/${assignment._id}`, { method: 'PATCH', token: owner.token, body: { status: 'active' } });
  assertStatus(result, 200, 'assignment reactivation');

  result = await request('/dashboard', { token: adminSession.token });
  assertStatus(result, 200, 'Admin dashboard');
  assert.equal(result.payload.data.role, 'admin');
  for (const path of ['/courses', '/subjects', '/batches', '/enrollments', '/teacher-assignments', '/institute/settings', '/audit-logs']) {
    result = await request(path, { token: adminSession.token });
    assertStatus(result, 403, `Admin denied Owner-only endpoint ${path}`);
  }
  result = await request(`/students/${student._id}`, { token: adminSession.token });
  assertStatus(result, 403, 'Admin cannot access private student profile');
  result = await request('/website-content/homepageHeadline', {
    method: 'PUT',
    token: adminSession.token,
    body: { value: `Acceptance content ${runId}`, isPublished: true },
  });
  assertStatus(result, 200, 'Admin can update allowlisted website content');
  result = await request('/website-content/not-allowed', {
    method: 'PUT',
    token: adminSession.token,
    body: { value: 'Not allowed', isPublished: true },
  });
  assertStatus(result, 400, 'non-allowlisted website content key rejected');

  result = await request('/dashboard', { token: teacherSession.token });
  assertStatus(result, 200, 'Teacher dashboard');
  assert.equal(result.payload.data.role, 'teacher');
  assert.equal(result.payload.data.todaySchedule.length, 1);
  result = await request('/teacher/batches', { token: teacherSession.token });
  assertStatus(result, 200, 'teacher batches endpoint');
  assert.equal(result.payload.data.length, 1);
  assert.equal(String(result.payload.data[0].batchId._id), batch._id);
  result = await request('/teacher/students', { token: teacherSession.token });
  assertStatus(result, 200, 'teacher student roster');
  assert.deepEqual(result.payload.data.map((item) => String(item.studentId._id)), [student._id]);
  result = await request(`/students/${student._id}`, { token: teacherSession.token });
  assertStatus(result, 200, 'teacher can read assigned student');
  result = await request(`/students/${unrelatedStudent._id}`, { token: teacherSession.token });
  assertStatus(result, 403, 'teacher cannot read unassigned student');

  result = await request('/dashboard', { token: studentSession.token });
  assertStatus(result, 200, 'Student dashboard');
  assert.equal(result.payload.data.role, 'student');
  result = await request('/my-record', { token: studentSession.token });
  assertStatus(result, 200, 'student own record');
  assert.equal(result.payload.data.enrollments.length, 1);
  result = await request(`/students/${student._id}`, { token: studentSession.token });
  assertStatus(result, 200, 'student can read own private record');
  result = await request(`/students/${unrelatedStudent._id}`, { token: studentSession.token });
  assertStatus(result, 403, 'student cannot read another student');
  result = await request(`/teachers/${teacher._id}`, { token: studentSession.token });
  assertStatus(result, 200, 'student can read assigned teacher');
  result = await request(`/teachers/${teacher._id}`, { token: unrelatedSession.token });
  assertStatus(result, 403, 'student cannot read a teacher outside own batch');

  result = await request(`/users/${student._id}/reset-password`, { method: 'POST', token: adminSession.token });
  assertStatus(result, 200, 'Admin issues single-use password reset');
  const resetToken = result.payload.data.resetToken;
  result = await request('/auth/reset-password', { method: 'POST', body: { token: resetToken, password: resetPassword } });
  assertStatus(result, 200, 'student password reset');
  result = await request('/auth/me', { token: studentSession.token });
  assertStatus(result, 401, 'password reset revokes the existing student access session');
  result = await request('/auth/reset-password', { method: 'POST', body: { token: resetToken, password: changedPassword } });
  assertStatus(result, 400, 'reset token is single-use');
  result = await request('/auth/login', { method: 'POST', body: { loginId: student.loginId, password: changedPassword }, clientIp: '192.0.2.42' });
  assertStatus(result, 401, 'old student password rejected after reset');
  const resetStudent = await login(student.loginId, resetPassword, '192.0.2.43');
  result = await request(`/users/${student._id}`, { method: 'PATCH', token: owner.token, body: { isActive: false } });
  assertStatus(result, 200, 'account deactivation');
  result = await request('/auth/me', { token: resetStudent.token });
  assertStatus(result, 401, 'deactivation rejects existing access session');
  result = await request('/auth/login', { method: 'POST', body: { loginId: student.loginId, password: resetPassword }, clientIp: '192.0.2.44' });
  assertStatus(result, 401, 'deactivated account cannot log in');
  result = await request(`/users/${student._id}`, { method: 'PATCH', token: owner.token, body: { isActive: true } });
  assertStatus(result, 200, 'account reactivation');
  const activeStudent = await login(student.loginId, resetPassword, '192.0.2.45');
  assert.equal(activeStudent.user.role, 'student');
  assert.equal(activeStudent.user.mustChangePassword, false);

  const forgotResult = await request('/auth/forgot-password', {
    method: 'POST',
    body: { loginId: teacher.loginId },
    clientIp: '192.0.2.50',
  });
  assertStatus(forgotResult, 200, 'development forgot-password flow');
  assert.ok(forgotResult.payload.data.developmentResetToken);
  result = await request('/auth/reset-password', {
    method: 'POST',
    body: { token: forgotResult.payload.data.developmentResetToken, password: resetPassword },
  });
  assertStatus(result, 200, 'development reset token is usable');
  result = await request('/auth/login', { method: 'POST', body: { loginId: teacher.loginId, password: changedPassword }, clientIp: '192.0.2.51' });
  assertStatus(result, 401, 'old teacher password rejected after forgot-password reset');
  const resetTeacher = await login(teacher.loginId, resetPassword, '192.0.2.52');
  assert.equal(resetTeacher.user.role, 'teacher');

  const extraCourse = await request('/courses', {
    method: 'POST', token: owner.token,
    body: { name: `Unreferenced course ${runId}`, duration: 1, durationUnit: 'months' },
  });
  assertStatus(extraCourse, 201, 'unreferenced course create');
  result = await request(`/courses/${extraCourse.payload.data._id}`, { method: 'DELETE', token: owner.token });
  assertStatus(result, 200, 'unreferenced course delete');
  result = await request(`/courses/${course._id}`, { method: 'DELETE', token: owner.token });
  assertStatus(result, 409, 'referenced course is protected from deletion');
  result = await request(`/subjects/${subject._id}`, { method: 'DELETE', token: owner.token });
  assertStatus(result, 409, 'assigned subject is protected from deletion');
  result = await request(`/subjects/${extraSubject._id}`, { method: 'DELETE', token: owner.token });
  assertStatus(result, 200, 'unassigned subject delete');
  result = await request(`/batches/${batch._id}`, { method: 'DELETE', token: owner.token });
  assertStatus(result, 409, 'enrolled batch is protected from deletion');
  result = await request(`/batches/${extraBatch._id}`, { method: 'DELETE', token: owner.token });
  assertStatus(result, 200, 'unreferenced batch delete');

  result = await request('/auth/logout', { method: 'POST', token: adminSession.token, cookie: adminSession.cookie });
  assertStatus(result, 200, 'Admin logout');
  result = await request('/auth/me', { token: adminSession.token });
  assertStatus(result, 401, 'logout invalidates access token immediately');
  result = await request('/auth/refresh', { method: 'POST', cookie: adminSession.cookie });
  assertStatus(result, 401, 'logout invalidates refresh cookie');

  result = await request('/auth/logout', { method: 'POST', token: resetTeacher.token });
  assertStatus(result, 200, 'Teacher logout works with access token');
  result = await request('/auth/me', { token: resetTeacher.token });
  assertStatus(result, 401, 'Teacher logout invalidates access token');
  result = await request('/auth/refresh', { method: 'POST', cookie: resetTeacher.cookie });
  assertStatus(result, 401, 'Teacher logout invalidates refresh token');

  result = await request('/auth/logout', { method: 'POST', token: activeStudent.token, cookie: activeStudent.cookie });
  assertStatus(result, 200, 'Student logout');
  result = await request('/auth/me', { token: activeStudent.token });
  assertStatus(result, 401, 'Student logout invalidates access token');

  result = await request('/auth/sessions', { token: owner.token });
  assertStatus(result, 200, 'session listing');
  const ownerCookie = owner.cookie;
  const ownerRefresh = ownerCookie.split('=')[1];
  const rotated = await request('/auth/refresh', { method: 'POST', cookie: ownerCookie });
  assertStatus(rotated, 200, 'refresh-token rotation');
  assert.ok(rotated.cookie && rotated.cookie !== ownerCookie);
  const ownerClaims = jwt.verify(ownerRefresh, process.env.JWT_REFRESH_SECRET);
  const storedSession = await Session.findById(ownerClaims.sid).select('+refreshTokenHash');
  assert.equal(storedSession.userId.toString(), ownerInitial.user.id);
  assert.equal(storedSession.refreshTokenHash, hashToken(rotated.cookie.split('=')[1]));
  assert.notEqual(storedSession.refreshTokenHash, ownerRefresh);
  result = await request('/auth/refresh', { method: 'POST', cookie: ownerCookie });
  assertStatus(result, 401, 'rotated refresh token replay rejected');
  result = await request('/auth/me', { token: rotated.payload.data.accessToken });
  assertStatus(result, 401, 'refresh replay revokes the session access token');

  const secondOwnerSession = await login(ownerLoginId, changedPassword, '192.0.2.12');
  result = await request('/auth/logout', { method: 'POST', token: secondOwnerSession.token });
  assertStatus(result, 200, 'Owner logout works without a refresh cookie');
  result = await request('/auth/me', { token: secondOwnerSession.token });
  assertStatus(result, 401, 'Owner logout invalidates access token');
  result = await request('/auth/refresh', { method: 'POST', cookie: secondOwnerSession.cookie });
  assertStatus(result, 401, 'Owner logout invalidates refresh token');

  const activeAccounts = await User.countDocuments({ isActive: true });
  assert.ok(activeAccounts >= 4, 'test users persist as real MongoDB records');
  console.info('Real MongoDB acceptance workflow completed; disposable fixture database contains the tested records.');
});
