import 'dotenv/config';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Session from '../models/Session.js';
import StudentProfile from '../models/StudentProfile.js';
import Course from '../models/Course.js';
import Batch from '../models/Batch.js';
import Enrollment from '../models/Enrollment.js';
import Announcement from '../models/Announcement.js';
import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';
import PushDevice from '../models/PushDevice.js';
import AuditLog from '../models/AuditLog.js';
import { connectDatabase } from '../config/db.js';
import { enqueueNotificationEvent } from '../services/notificationEvents.js';
import { processNotificationQueue } from '../services/notificationProviders.js';
import { encryptPushToken, decryptPushToken } from '../services/pushTokenCrypto.js';

if (!process.env.JWT_ACCESS_SECRET) process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
if (!process.env.JWT_REFRESH_SECRET) process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
if (!process.env.PUSH_TOKEN_ENCRYPTION_KEY) process.env.PUSH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString('base64');

const { default: app } = await import('../app.js');
const runId = randomUUID().replace(/-/g, '').slice(0, 12);
const users = [];
const announcements = [];
const courses = [];
const batches = [];
let server;
let baseUrl;
let owner;
let admin;
let student;
let unrelatedStudent;

async function request(route, { method = 'GET', token, body, signal } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${baseUrl}/api${route}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(signal ? { signal } : {}),
  });
  const payload = response.headers.get('content-type')?.includes('application/json')
    ? await response.json()
    : await response.text();
  return { response, payload };
}

function assertStatus(result, status, description) {
  assert.equal(result.response.status, status, `${description}: ${JSON.stringify(result.payload)}`);
}

async function createUser(role) {
  const user = await User.create({
    name: `Phase 3 ${role} ${runId}`,
    loginId: `p3.${role}.${runId}.${randomBytes(3).toString('hex')}`,
    password: await bcrypt.hash(randomBytes(24).toString('base64url'), 10),
    role,
    isActive: true,
    mustChangePassword: false,
  });
  users.push(user);
  return user;
}

async function authenticate(user) {
  const password = randomBytes(24).toString('base64url');
  user.password = await bcrypt.hash(password, 10);
  await user.save();
  const result = await request('/auth/login', { method: 'POST', body: { loginId: user.loginId, password } });
  assertStatus(result, 200, `login as ${user.role}`);
  return { account: user, token: result.payload.data.accessToken };
}

before(async () => {
  assert.ok(process.env.MONGODB_URI, 'MONGODB_URI must point to a dedicated local Phase 3 acceptance database');
  const uri = new URL(process.env.MONGODB_URI);
  assert.equal(uri.hostname, '127.0.0.1', 'Acceptance tests must use local MongoDB only');
  assert.match(uri.pathname, /^\/vci_phase3_acceptance_[a-z0-9_]+$/i, 'Use a new isolated vci_phase3_acceptance database');
  assert.notEqual(uri.pathname.toLowerCase(), '/test', 'The default MongoDB test database is prohibited');
  await connectDatabase(process.env.MONGODB_URI);
  const existingCollections = await mongoose.connection.db.listCollections().toArray();
  const populatedCollections = [];
  for (const collection of existingCollections) {
    if (await mongoose.connection.db.collection(collection.name).countDocuments()) populatedCollections.push(collection.name);
  }
  assert.deepEqual(populatedCollections, [], 'Use a fresh, empty Phase 3 acceptance database');
  await Promise.all([
    User.init(), Session.init(), StudentProfile.init(), Course.init(), Batch.init(), Enrollment.init(),
    Announcement.init(), Notification.init(), NotificationPreference.init(), PushDevice.init(), AuditLog.init(),
  ]);
  owner = await createUser('owner');
  admin = await createUser('admin');
  student = await createUser('student');
  unrelatedStudent = await createUser('student');
  await StudentProfile.create({ userId: student._id, phone: '+15551234567' });
  await StudentProfile.create({ userId: unrelatedStudent._id, phone: '+15557654321' });
  const course = await Course.create({ name: `Phase 3 course ${runId}`, duration: 1, durationUnit: 'months', createdBy: owner._id });
  courses.push(course);
  const now = new Date();
  const batch = await Batch.create({
    name: `Phase 3 batch ${runId}`,
    courseId: course._id,
    startDate: new Date(now.getTime() - 86400000),
    endDate: new Date(now.getTime() + 30 * 86400000),
    startTime: '09:00',
    endTime: '10:00',
    daysOfWeek: ['mon'],
    capacity: 10,
    status: 'active',
  });
  batches.push(batch);
  await Enrollment.create({
    studentId: student._id,
    courseId: course._id,
    batchId: batch._id,
    courseStartDate: batch.startDate,
    expectedCompletionDate: batch.endDate,
    status: 'active',
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  owner = await authenticate(owner);
  admin = await authenticate(admin);
  student = await authenticate(student);
  unrelatedStudent = await authenticate(unrelatedStudent);
});

after(async () => {
  if (server) await new Promise((resolve) => server.close((error) => error ? resolve() : resolve()));
  const userIds = users.map((user) => user._id);
  if (mongoose.connection.readyState) {
    await Promise.all([
      Notification.deleteMany({ recipientId: { $in: userIds } }),
      NotificationPreference.deleteMany({ userId: { $in: userIds } }),
      PushDevice.deleteMany({ userId: { $in: userIds } }),
      Session.deleteMany({ userId: { $in: userIds } }),
      AuditLog.deleteMany({ actorId: { $in: userIds } }),
      Announcement.deleteMany({ _id: { $in: announcements } }),
      Enrollment.deleteMany({ studentId: { $in: userIds } }),
      StudentProfile.deleteMany({ userId: { $in: userIds } }),
      Batch.deleteMany({ _id: { $in: batches.map((item) => item._id) } }),
      Course.deleteMany({ _id: { $in: courses.map((item) => item._id) } }),
      User.deleteMany({ _id: { $in: userIds } }),
    ]);
    await mongoose.disconnect();
  }
});

test('notification audiences, account boundaries, push-token encryption and provider retries use isolated MongoDB data', { timeout: 90000 }, async () => {
  const announcement = await request('/announcements', {
    method: 'POST',
    token: owner.token,
    body: {
      title: `Batch notice ${runId}`,
      body: 'This notice is limited to one active batch.',
      targetRoles: ['student'],
      batchIds: [String(batches[0]._id)],
      isPublished: true,
    },
  });
  assertStatus(announcement, 201, 'Owner publishes a batch-targeted announcement');
  announcements.push(announcement.payload.data._id);

  const studentAnnouncements = await request('/announcements', { token: student.token });
  const unrelatedAnnouncements = await request('/announcements', { token: unrelatedStudent.token });
  assertStatus(studentAnnouncements, 200, 'assigned student views announcements');
  assertStatus(unrelatedAnnouncements, 200, 'unassigned student views announcements');
  assert.ok(studentAnnouncements.payload.data.some((item) => item._id === announcement.payload.data._id));
  assert.equal(unrelatedAnnouncements.payload.data.some((item) => item._id === announcement.payload.data._id), false);

  const adminTargeting = await request('/announcements', {
    method: 'POST',
    token: admin.token,
    body: { title: 'Forbidden audience', body: 'Admin cannot target Owner.', targetRoles: ['owner'] },
  });
  assertStatus(adminTargeting, 403, 'Admin cannot target Owner with an announcement');
  assertStatus(await request('/notifications/delivery-status', { token: admin.token }), 403, 'Admin cannot view Owner-only delivery status');
  const batchOptions = await request('/announcements/target-batches', { token: admin.token });
  assertStatus(batchOptions, 200, 'Admin can load batch names for audience selection');
  assert.ok(batchOptions.payload.data.some((item) => item.id === String(batches[0]._id)));

  const inbox = await request('/notifications?limit=20', { token: student.token });
  const unrelatedInbox = await request('/notifications?limit=20', { token: unrelatedStudent.token });
  const announcementNotice = inbox.payload.data.find((item) => item.eventKey.startsWith(`announcement:${announcement.payload.data._id}:`));
  assert.ok(announcementNotice, 'published announcement creates a persisted in-app notice');
  assert.equal(unrelatedInbox.payload.data.some((item) => item.eventKey === announcementNotice.eventKey), false);

  const recipient = await User.findById(student.account._id);
  const event = {
    eventKey: `phase3:${runId}:dedupe`,
    category: 'academic',
    title: 'Deduplicated event',
    body: 'One event should produce one record.',
    data: { route: '/student/dashboard' },
    recipients: [recipient],
  };
  assert.equal((await enqueueNotificationEvent(event)).created, 1);
  assert.equal((await enqueueNotificationEvent(event)).created, 0);
  assert.equal(await Notification.countDocuments({ recipientId: recipient._id, eventKey: event.eventKey, channel: 'in_app' }), 1);

  const ownerRead = await request(`/notifications/${announcementNotice._id}/read`, { method: 'PATCH', token: owner.token });
  assertStatus(ownerRead, 404, 'another account cannot read a student notification');
  const markRead = await request(`/notifications/${announcementNotice._id}/read`, { method: 'PATCH', token: student.token });
  assertStatus(markRead, 200, 'student can mark their own notification read');
  assert.ok(markRead.payload.data.readAt);

  const token = `device-token-${randomBytes(24).toString('hex')}`;
  const device = await request('/notifications/devices', {
    method: 'POST',
    token: student.token,
    body: { token, platform: 'web', deviceKey: `phase3-device-${runId}` },
  });
  assertStatus(device, 201, 'student registers a push device');
  assert.equal(JSON.stringify(device.payload).includes(token), false, 'API response does not return the raw push token');
  const storedDevice = await PushDevice.findById(device.payload.data._id).select('+encryptedToken +iv +authTag +tokenHash');
  assert.equal(decryptPushToken(storedDevice), token);
  const encrypted = encryptPushToken(token);
  encrypted.authTag = Buffer.alloc(16).toString('base64');
  assert.throws(() => decryptPushToken(encrypted));
  assertStatus(await request('/notifications/devices', {
    method: 'POST',
    token: unrelatedStudent.token,
    body: { token, platform: 'web', deviceKey: `other-device-${runId}` },
  }), 409, 'an active token cannot be registered to another account');
  assertStatus(await request(`/notifications/devices/${device.payload.data._id}`, { method: 'DELETE', token: student.token }), 200, 'student can revoke their own device');
  const revokedDevice = await PushDevice.findById(device.payload.data._id).select('+encryptedToken +iv +authTag +tokenHash');
  assert.ok(revokedDevice.disabledAt);
  assert.equal(revokedDevice.encryptedToken, '', 'revocation erases encrypted push credentials');
  assert.equal(revokedDevice.tokenHash, '');
  const reclaimedDevice = await request('/notifications/devices', {
    method: 'POST',
    token: unrelatedStudent.token,
    body: { token, platform: 'web', deviceKey: `other-device-${runId}` },
  });
  assertStatus(reclaimedDevice, 201, 'another account can register a token after revocation');
  assertStatus(await request(`/notifications/devices/${reclaimedDevice.payload.data._id}`, { method: 'DELETE', token: unrelatedStudent.token }), 200, 'second account can revoke its own device');

  assertStatus(await request('/notifications/preferences', {
    method: 'PATCH',
    token: student.token,
    body: { sms: true, smsOptIn: true },
  }), 200, 'student stores explicit SMS consent');
  const providerEvent = {
    eventKey: `phase3:${runId}:provider`,
    category: 'academic',
    title: 'Provider test',
    body: 'This event uses a test-only provider adapter.',
    data: { route: '/student/dashboard' },
    recipients: [recipient],
  };
  await enqueueNotificationEvent(providerEvent);
  const smsNotice = await Notification.findOne({ recipientId: recipient._id, eventKey: providerEvent.eventKey, channel: 'sms' });
  assert.ok(smsNotice);
  let adapterCalls = 0;
  const safeEnv = { NODE_ENV: 'production', NOTIFICATION_DELIVERY_ENABLED: 'true' };
  await processNotificationQueue({
    env: safeEnv,
    adapters: { sms: async () => { adapterCalls += 1; throw Object.assign(new Error('test failure'), { code: 'test_temporary' }); } },
  });
  const retrying = await Notification.findById(smsNotice._id);
  assert.equal(retrying.deliveryStatus, 'retry');
  assert.equal(retrying.attemptCount, 1);
  retrying.nextAttemptAt = new Date(0);
  await retrying.save();
  await processNotificationQueue({
    env: safeEnv,
    adapters: { sms: async () => { adapterCalls += 1; return { status: 'sent', providerMessageId: 'test-adapter-only' }; } },
  });
  const delivered = await Notification.findById(smsNotice._id);
  assert.equal(delivered.deliveryStatus, 'sent');
  assert.equal(delivered.attemptCount, 1);
  assert.equal(adapterCalls, 2, 'only test adapters handled external channel attempts');

  const controller = new AbortController();
  try {
    const stream = await fetch(`${baseUrl}/api/notifications/stream`, {
      headers: { authorization: `Bearer ${student.token}` },
      signal: controller.signal,
    });
    assert.equal(stream.status, 200, 'authenticated notification stream opens');
    const reader = stream.body.getReader();
    const decoder = new TextDecoder();
    assert.match(decoder.decode((await reader.read()).value), /connected/);
    await enqueueNotificationEvent({
      eventKey: `phase3:${runId}:sse`,
      category: 'system',
      title: 'Live stream event',
      body: 'New notification',
      recipients: [recipient],
    });
    const frame = decoder.decode((await reader.read()).value);
    assert.match(frame, /Live stream event/);
  } finally {
    controller.abort();
  }
});
