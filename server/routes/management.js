import { Router } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, requirePasswordChanged, allowRoles } from '../middleware/requireAuth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { getPagination, sendData } from '../utils/responses.js';
import { audit } from '../services/audit.js';
import { createOpaqueToken, hashToken } from '../utils/tokens.js';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import TeacherProfile from '../models/TeacherProfile.js';
import Course from '../models/Course.js';
import Subject from '../models/Subject.js';
import Batch from '../models/Batch.js';
import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import PasswordReset from '../models/PasswordReset.js';
import InstituteSetting from '../models/InstituteSetting.js';
import Announcement from '../models/Announcement.js';
import WebsiteContent from '../models/WebsiteContent.js';
import AuditLog from '../models/AuditLog.js';
import Session from '../models/Session.js';
import Attendance from '../models/Attendance.js';
import FeeAccount from '../models/FeeAccount.js';
import Assignment from '../models/Assignment.js';
import AssignmentSubmission from '../models/AssignmentSubmission.js';
import McqTest from '../models/McqTest.js';
import cloudinary, { cloudinaryConfigured } from '../config/cloudinary.js';
import { announcementFilterForUser, announcementRecipients } from '../services/announcementAudience.js';
import { enqueueNotificationSafely } from '../services/notificationEvents.js';

const router = Router();
router.use(requireAuth, requirePasswordChanged);
const ownerOnly = allowRoles('owner');
const ownerAdmin = allowRoles('owner', 'admin');
const id = z.string().refine(mongoose.isValidObjectId, 'Invalid record ID');
const status = z.enum(['active', 'inactive']);
const profileSchema = z.object({
  phone: z.string().trim().max(24).optional(),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
  address: z.string().trim().max(500).optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.enum(['female', 'male', 'non_binary', 'prefer_not_to_say']).optional(),
  admissionDate: z.coerce.date().optional(),
  qualification: z.string().trim().max(200).optional(),
  joiningDate: z.coerce.date().optional(),
  profileImage: z.string().url().max(1000).optional().or(z.literal('')),
}).strict();

function assertId(value) {
  if (!mongoose.isValidObjectId(value)) throw new AppError(400, 'Invalid record ID');
}

function searchFilter(query, fields) {
  if (!query) return {};
  const escaped = String(query).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { $or: fields.map((field) => ({ [field]: { $regex: escaped, $options: 'i' } })) };
}

async function paginated(Model, filter, req, populate = '') {
  const { page, limit, skip } = getPagination(req.query);
  const [records, total] = await Promise.all([
    Model.find(filter).populate(populate).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Model.countDocuments(filter),
  ]);
  return { records, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
}

function userView(user) {
  return user ? { _id: String(user._id), id: String(user._id), name: user.name, loginId: user.loginId, role: user.role, isActive: user.isActive } : user;
}

// Phase 2 dashboard summaries follow the same role boundaries as their module APIs.
router.get('/dashboard', asyncHandler(async (req, res) => {
  const role = req.user.role;
  if (role === 'owner') {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const [students, teachers, courses, subjects, batches, recentAdmissions, activeBatches, recentActivity, attendanceToday, feeTotals, openAssignments, upcomingTests] = await Promise.all([
      User.countDocuments({ role: 'student', isActive: true }),
      User.countDocuments({ role: 'teacher', isActive: true }),
      Course.countDocuments({ status: 'active' }),
      Subject.countDocuments({ status: 'active' }),
      Batch.countDocuments({ status: { $ne: 'inactive' } }),
      Enrollment.find().sort({ admissionDate: -1 }).limit(5).populate('studentId', 'name loginId').populate('courseId', 'name').populate('batchId', 'name'),
      Batch.find({ status: 'active' }).populate('courseId', 'name').sort({ startDate: 1 }).limit(5),
      AuditLog.find().sort({ createdAt: -1 }).limit(6).populate('actorId', 'name').select('actorId action targetType createdAt'),
      Attendance.countDocuments({ date: { $gte: today, $lt: tomorrow } }),
      FeeAccount.aggregate([
        { $project: { totalPaise: '$totalAmountPaise', paidPaise: { $reduce: { input: '$payments', initialValue: 0, in: { $add: ['$$value', '$$this.amountPaise'] } } } } },
        { $group: { _id: null, totalPaise: { $sum: '$totalPaise' }, paidPaise: { $sum: '$paidPaise' } } },
      ]),
      Assignment.countDocuments({ status: 'published', dueAt: { $gte: new Date() } }),
      McqTest.countDocuments({ status: 'published', endsAt: { $gte: new Date() } }),
    ]);
    const fees = feeTotals[0] || { totalPaise: 0, paidPaise: 0 };
    return sendData(res, {
      role,
      totals: { students, teachers, courses, subjects, batches },
      phase2: {
        attendanceToday,
        fees: { total: fees.totalPaise / 100, paid: fees.paidPaise / 100, balance: (fees.totalPaise - fees.paidPaise) / 100 },
        openAssignments,
        upcomingTests,
      },
      recentAdmissions, activeBatches, recentActivity,
    });
  }
  if (role === 'admin') {
    const [students, teachers, activeUsers, inactiveUsers, recentUsers] = await Promise.all([
      User.countDocuments({ role: 'student' }),
      User.countDocuments({ role: 'teacher' }),
      User.countDocuments({ role: { $in: ['student', 'teacher'] }, isActive: true }),
      User.countDocuments({ role: { $in: ['student', 'teacher'] }, isActive: false }),
      User.find({ role: { $in: ['student', 'teacher'] } }).select('name loginId role isActive createdAt').sort({ createdAt: -1 }).limit(6),
    ]);
    return sendData(res, { role, totals: { students, teachers, activeUsers, inactiveUsers }, recentUsers });
  }
  if (role === 'teacher') {
    const assignments = await TeacherAssignment.find({ teacherId: req.user.id, status: 'active' })
      .populate({ path: 'batchId', populate: { path: 'courseId', select: 'name' } })
      .populate('subjectId', 'name')
      .sort({ assignedAt: -1 });
    const batchIds = assignments.map((item) => item.batchId?._id).filter(Boolean);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const announcementFilter = await announcementFilterForUser(req.user);
    const [studentCount, attendanceToday, openAssignments, upcomingTests, announcements] = await Promise.all([
      Enrollment.countDocuments({ batchId: { $in: batchIds }, status: 'active' }),
      Attendance.countDocuments({ batchId: { $in: batchIds }, date: { $gte: today, $lt: tomorrow } }),
      Assignment.countDocuments({ batchId: { $in: batchIds }, status: 'published', dueAt: { $gte: new Date() } }),
      McqTest.countDocuments({ batchId: { $in: batchIds }, status: 'published', endsAt: { $gte: new Date() } }),
      Announcement.find(announcementFilter).sort({ createdAt: -1 }).limit(4).select('title body createdAt'),
    ]);
    const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const todaySchedule = assignments.filter((item) => item.batchId
      && item.batchId.status === 'active'
      && item.batchId.startDate <= today
      && item.batchId.endDate >= today
      && item.batchId.daysOfWeek.includes(dayNames[today.getDay()]));
    return sendData(res, { role, assignments, studentCount, todaySchedule, announcements, phase2: { attendanceToday, openAssignments, upcomingTests } });
  }
  const announcementFilter = await announcementFilterForUser(req.user);
  const [profile, enrollment, announcements] = await Promise.all([
    StudentProfile.findOne({ userId: req.user.id }),
    Enrollment.findOne({ studentId: req.user.id, status: 'active' })
      .populate('courseId', 'name description duration durationUnit')
      .populate('batchId', 'name startDate endDate startTime endTime status'),
    Announcement.find(announcementFilter).sort({ createdAt: -1 }).limit(4).select('title body createdAt'),
  ]);
  const assignments = enrollment ? await TeacherAssignment.find({ batchId: enrollment.batchId._id, status: 'active' })
    .populate('subjectId', 'name description')
    .populate('teacherId', 'name') : [];
  let phase2 = { attendance: { present: 0, recorded: 0, percentage: 0 }, feeBalance: 0, pendingAssignments: 0, availableTests: 0 };
  if (enrollment) {
    const [attendance, feeAccount, dueAssignments, availableTests] = await Promise.all([
      Attendance.aggregate([
        { $match: { studentId: req.user._id } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
      FeeAccount.findOne({ studentId: req.user._id }).select('totalAmountPaise payments'),
      Assignment.find({ batchId: enrollment.batchId._id, status: 'published', dueAt: { $gte: new Date() } }).select('_id'),
      McqTest.countDocuments({ batchId: enrollment.batchId._id, status: 'published', endsAt: { $gte: new Date() } }),
    ]);
    const attendanceCounts = { present: 0, absent: 0, leave: 0 };
    for (const row of attendance) attendanceCounts[row._id] = row.count;
    const recorded = attendanceCounts.present + attendanceCounts.absent + attendanceCounts.leave;
    const submittedIds = dueAssignments.length
      ? await AssignmentSubmission.distinct('assignmentId', { studentId: req.user._id, assignmentId: { $in: dueAssignments.map((item) => item._id) } })
      : [];
    const paidPaise = feeAccount?.payments.reduce((sum, item) => sum + item.amountPaise, 0) || 0;
    phase2 = {
      attendance: { present: attendanceCounts.present, recorded, percentage: recorded ? Math.round((attendanceCounts.present / recorded) * 10000) / 100 : 0 },
      feeBalance: feeAccount ? Math.max(0, feeAccount.totalAmountPaise - paidPaise) / 100 : 0,
      pendingAssignments: Math.max(0, dueAssignments.length - submittedIds.length),
      availableTests,
    };
  }
  return sendData(res, { role, profile, enrollment, assignments, announcements, phase2 });
}));

// User accounts and credentials are only manageable by the Owner and Admin.
router.get('/users', ownerAdmin, asyncHandler(async (req, res) => {
  const roles = req.user.role === 'owner' ? ['admin', 'teacher', 'student'] : ['teacher', 'student'];
  const filter = { role: { $in: roles }, ...searchFilter(req.query.search, ['name', 'loginId']) };
  if (req.query.role && roles.includes(req.query.role)) filter.role = req.query.role;
  if (['true', 'false'].includes(req.query.active)) filter.isActive = req.query.active === 'true';
  const result = await paginated(User, filter, req);
  const users = result.records.map(userView);
  if (req.user.role === 'owner') {
    const userIds = result.records.map((user) => user._id);
    const [studentProfiles, teacherProfiles] = await Promise.all([
      StudentProfile.find({ userId: { $in: userIds } }),
      TeacherProfile.find({ userId: { $in: userIds } }),
    ]);
    const profiles = new Map([
      ...studentProfiles.map((profile) => [String(profile.userId), profile.toJSON()]),
      ...teacherProfiles.map((profile) => [String(profile.userId), profile.toJSON()]),
    ]);
    for (const user of users) user.profile = profiles.get(user._id);
  }
  return sendData(res, users, 200, result.meta);
}));

router.post('/users', ownerAdmin, asyncHandler(async (req, res) => {
  const input = z.object({
    name: z.string().trim().min(2).max(120),
    loginId: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/),
    password: z.string().min(12).max(72).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password cannot exceed 72 UTF-8 bytes'),
    role: z.enum(['admin', 'teacher', 'student']),
    profile: profileSchema.optional(),
  }).strict().parse(req.body);
  if (input.role === 'admin' && req.user.role !== 'owner') throw new AppError(403, 'Only the Owner can create Admin accounts');
  if (input.profile && req.user.role !== 'owner') throw new AppError(403, 'Only the Owner can create private profile details');
  const user = await User.create({
    name: input.name,
    loginId: input.loginId.toLowerCase(),
    password: await bcrypt.hash(input.password, 12),
    role: input.role,
    mustChangePassword: true,
  });
  if (input.role === 'student' && input.profile) await StudentProfile.create({ userId: user._id, ...input.profile });
  if (input.role === 'teacher' && input.profile) await TeacherProfile.create({ userId: user._id, ...input.profile });
  await audit(req, 'user.created', 'User', user._id, { role: user.role });
  return sendData(res, userView(user), 201);
}));

router.patch('/users/:userId', ownerAdmin, asyncHandler(async (req, res) => {
  assertId(req.params.userId);
  const input = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    loginId: z.string().trim().min(3).max(80).regex(/^[a-zA-Z0-9._-]+$/).optional(),
    isActive: z.boolean().optional(),
    profile: profileSchema.partial().optional(),
  }).strict().refine((data) => Object.keys(data).length > 0, 'At least one field is required').parse(req.body);
  const user = await User.findById(req.params.userId);
  if (!user) throw new AppError(404, 'User not found');
  if (input.profile && req.user.role !== 'owner') throw new AppError(403, 'Only the Owner can update private profile details');
  if (user.role === 'owner' || (user.role === 'admin' && req.user.role !== 'owner')) {
    throw new AppError(403, 'You cannot manage this account');
  }
  if (input.name !== undefined) user.name = input.name;
  if (input.loginId !== undefined) user.loginId = input.loginId.toLowerCase();
  if (input.isActive !== undefined) user.isActive = input.isActive;
  await user.save();
  if (input.isActive === false) await SessionForUser(user._id);
  if (input.profile && user.role === 'student') {
    await StudentProfile.findOneAndUpdate({ userId: user._id }, { $set: input.profile }, { upsert: true, runValidators: true });
  } else if (input.profile && user.role === 'teacher') {
    await TeacherProfile.findOneAndUpdate({ userId: user._id }, { $set: input.profile }, { upsert: true, runValidators: true });
  }
  await audit(req, 'user.updated', 'User', user._id, { isActive: user.isActive });
  return sendData(res, userView(user));
}));

async function SessionForUser(userId) {
  await Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

router.post('/users/:userId/reset-password', ownerAdmin, asyncHandler(async (req, res) => {
  assertId(req.params.userId);
  const user = await User.findById(req.params.userId);
  if (!user) throw new AppError(404, 'User not found');
  if (user.role === 'owner' || (user.role === 'admin' && req.user.role !== 'owner')) {
    throw new AppError(403, 'You cannot reset this account');
  }
  const rawToken = createOpaqueToken();
  await PasswordReset.deleteMany({ userId: user._id, usedAt: null });
  await PasswordReset.create({
    userId: user._id,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    createdBy: req.user._id,
  });
  await audit(req, 'password.reset-issued', 'User', user._id);
  return sendData(res, { resetToken: rawToken, expiresInMinutes: 30 });
}));

// Institute catalog is intentionally Owner-only.
router.get('/courses', ownerOnly, asyncHandler(async (req, res) => {
  const filter = { ...searchFilter(req.query.search, ['name', 'description']) };
  if (['active', 'inactive'].includes(req.query.status)) filter.status = req.query.status;
  const result = await paginated(Course, filter, req);
  return sendData(res, result.records, 200, result.meta);
}));
const courseInput = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
  duration: z.number().int().min(1),
  durationUnit: z.enum(['days', 'weeks', 'months', 'years']),
  status: status.optional(),
}).strict();
router.post('/courses', ownerOnly, asyncHandler(async (req, res) => {
  const input = courseInput.parse(req.body);
  const course = await Course.create({ ...input, createdBy: req.user._id });
  await audit(req, 'course.created', 'Course', course._id);
  return sendData(res, course, 201);
}));
router.get('/courses/:courseId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.courseId);
  const course = await Course.findById(req.params.courseId);
  if (!course) throw new AppError(404, 'Course not found');
  return sendData(res, course);
}));
router.patch('/courses/:courseId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.courseId);
  const input = courseInput.partial().refine((data) => Object.keys(data).length > 0, 'At least one field is required').parse(req.body);
  const course = await Course.findByIdAndUpdate(req.params.courseId, { $set: input }, { returnDocument: 'after', runValidators: true });
  if (!course) throw new AppError(404, 'Course not found');
  await audit(req, 'course.updated', 'Course', course._id);
  return sendData(res, course);
}));
router.delete('/courses/:courseId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.courseId);
  const [subjects, batches, enrollments] = await Promise.all([
    Subject.exists({ courseId: req.params.courseId }),
    Batch.exists({ courseId: req.params.courseId }),
    Enrollment.exists({ courseId: req.params.courseId }),
  ]);
  if (subjects || batches || enrollments) throw new AppError(409, 'Course is referenced by other records; deactivate it instead');
  const course = await Course.findByIdAndDelete(req.params.courseId);
  if (!course) throw new AppError(404, 'Course not found');
  await audit(req, 'course.deleted', 'Course', course._id);
  return sendData(res, { message: 'Course deleted' });
}));

const subjectInput = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
  courseId: id,
  duration: z.number().int().min(1).optional(),
  status: status.optional(),
}).strict();
router.route('/subjects')
  .get(ownerOnly, asyncHandler(async (req, res) => {
    const filter = { ...searchFilter(req.query.search, ['name']), ...(req.query.courseId ? { courseId: req.query.courseId } : {}) };
    if (['active', 'inactive'].includes(req.query.status)) filter.status = req.query.status;
    const result = await paginated(Subject, filter, req, 'courseId');
    return sendData(res, result.records, 200, result.meta);
  }))
  .post(ownerOnly, asyncHandler(async (req, res) => {
    const input = subjectInput.parse(req.body);
    assertId(input.courseId);
    if (!(await Course.exists({ _id: input.courseId }))) throw new AppError(400, 'Selected course does not exist');
    const subject = await Subject.create(input);
    await audit(req, 'subject.created', 'Subject', subject._id);
    return sendData(res, subject, 201);
  }));
router.patch('/subjects/:subjectId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.subjectId);
  const input = subjectInput.partial().refine((data) => Object.keys(data).length > 0, 'At least one field is required').parse(req.body);
  if (input.courseId && !(await Course.exists({ _id: input.courseId }))) throw new AppError(400, 'Selected course does not exist');
  const subject = await Subject.findById(req.params.subjectId);
  if (!subject) throw new AppError(404, 'Subject not found');
  if (input.courseId && String(input.courseId) !== String(subject.courseId) && await TeacherAssignment.exists({ subjectId: subject._id })) {
    throw new AppError(409, 'Subject course cannot change while assignment history exists');
  }
  Object.assign(subject, input);
  await subject.save();
  await audit(req, 'subject.updated', 'Subject', subject._id);
  return sendData(res, subject);
}));
router.delete('/subjects/:subjectId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.subjectId);
  if (await TeacherAssignment.exists({ subjectId: req.params.subjectId })) throw new AppError(409, 'Subject has assignment history; deactivate it instead');
  const subject = await Subject.findByIdAndDelete(req.params.subjectId);
  if (!subject) throw new AppError(404, 'Subject not found');
  await audit(req, 'subject.deleted', 'Subject', subject._id);
  return sendData(res, { message: 'Subject deleted' });
}));

const daysOfWeekSchema = z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])).min(1).max(7);
const batchFields = z.object({
  name: z.string().trim().min(2).max(120),
  courseId: id,
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  daysOfWeek: daysOfWeekSchema.optional(),
  capacity: z.number().int().min(1).max(1000),
  status: z.enum(['upcoming', 'active', 'completed', 'inactive']).optional(),
}).strict();
const batchCreateInput = batchFields.extend({
  daysOfWeek: daysOfWeekSchema.default(['mon', 'tue', 'wed', 'thu', 'fri']),
}).refine((data) => data.endDate > data.startDate, { message: 'End date must be after start date', path: ['endDate'] })
  .refine((data) => data.endTime > data.startTime, { message: 'End time must be after start time', path: ['endTime'] });
router.route('/batches')
  .get(ownerOnly, asyncHandler(async (req, res) => {
    const filter = { ...searchFilter(req.query.search, ['name']), ...(req.query.courseId ? { courseId: req.query.courseId } : {}) };
    if (['upcoming', 'active', 'completed', 'inactive'].includes(req.query.status)) filter.status = req.query.status;
    const result = await paginated(Batch, filter, req, 'courseId');
    return sendData(res, result.records, 200, result.meta);
  }))
  .post(ownerOnly, asyncHandler(async (req, res) => {
    const input = batchCreateInput.parse(req.body);
    assertId(input.courseId);
    if (!(await Course.exists({ _id: input.courseId, status: 'active' }))) throw new AppError(400, 'Selected course is missing or inactive');
    const batch = await Batch.create(input);
    await audit(req, 'batch.created', 'Batch', batch._id);
    return sendData(res, batch, 201);
  }));
router.patch('/batches/:batchId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.batchId);
  const input = batchFields.partial().refine((data) => Object.keys(data).length > 0, 'At least one field is required').parse(req.body);
  const current = await Batch.findById(req.params.batchId);
  if (!current) throw new AppError(404, 'Batch not found');
  const merged = { ...current.toObject(), ...input };
  if (merged.endDate <= merged.startDate || merged.endTime <= merged.startTime) throw new AppError(400, 'Batch end date and time must follow the start');
  if (input.courseId && !(await Course.exists({ _id: input.courseId, status: 'active' }))) throw new AppError(400, 'Selected course is missing or inactive');
  const activeEnrollmentCount = await Enrollment.countDocuments({ batchId: current._id, status: 'active' });
  if (input.capacity !== undefined && input.capacity < activeEnrollmentCount) {
    throw new AppError(409, 'Capacity cannot be lower than current active enrollment');
  }
  if (input.courseId && String(input.courseId) !== String(current.courseId)
    && (await Enrollment.exists({ batchId: current._id }) || await TeacherAssignment.exists({ batchId: current._id }))) {
    throw new AppError(409, 'Batch course cannot change while enrollment or assignment history exists');
  }
  if ((input.startDate || input.endDate) && await Enrollment.exists({
    batchId: current._id,
    status: 'active',
    $or: [
      { courseStartDate: { $lt: merged.startDate } },
      { expectedCompletionDate: { $gt: merged.endDate } },
    ],
  })) throw new AppError(409, 'Batch dates cannot exclude active enrollment dates');
  if (['inactive', 'completed'].includes(input.status) && activeEnrollmentCount > 0) {
    throw new AppError(409, 'Complete or withdraw active enrollments before closing this batch');
  }
  Object.assign(current, input);
  await current.save();
  await audit(req, 'batch.updated', 'Batch', current._id);
  return sendData(res, current);
}));
router.delete('/batches/:batchId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.batchId);
  const [enrollments, assignments] = await Promise.all([
    Enrollment.exists({ batchId: req.params.batchId }),
    TeacherAssignment.exists({ batchId: req.params.batchId }),
  ]);
  if (enrollments || assignments) throw new AppError(409, 'Batch has enrollment or assignment history; mark it inactive instead');
  const batch = await Batch.findByIdAndDelete(req.params.batchId);
  if (!batch) throw new AppError(404, 'Batch not found');
  await audit(req, 'batch.deleted', 'Batch', batch._id);
  return sendData(res, { message: 'Batch deleted' });
}));

// Owner handles admissions and assignment; capacity, active-account and course links are checked server-side.
router.get('/enrollments', ownerOnly, asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.studentId) filter.studentId = req.query.studentId;
  if (req.query.batchId) filter.batchId = req.query.batchId;
  if (['active', 'completed', 'withdrawn'].includes(req.query.status)) filter.status = req.query.status;
  const result = await paginated(Enrollment, filter, req, 'studentId courseId batchId');
  return sendData(res, result.records, 200, result.meta);
}));
router.post('/enrollments', ownerOnly, asyncHandler(async (req, res) => {
  const input = z.object({
    studentId: id,
    courseId: id,
    batchId: id,
    admissionDate: z.coerce.date().optional(),
    courseStartDate: z.coerce.date(),
    expectedCompletionDate: z.coerce.date(),
  }).strict().parse(req.body);
  const [student, course, batch] = await Promise.all([
    User.findOne({ _id: input.studentId, role: 'student', isActive: true }),
    Course.findOne({ _id: input.courseId, status: 'active' }),
    Batch.findOne({ _id: input.batchId, status: { $in: ['upcoming', 'active'] } }),
  ]);
  if (!student) throw new AppError(400, 'Student account is unavailable');
  if (!course || !batch || String(batch.courseId) !== input.courseId) throw new AppError(400, 'Batch must belong to the selected active course');
  if (input.expectedCompletionDate <= input.courseStartDate) throw new AppError(400, 'Completion date must follow course start date');
  if (input.courseStartDate < batch.startDate || input.courseStartDate > batch.endDate || input.expectedCompletionDate > batch.endDate) {
    throw new AppError(400, 'Enrollment dates must fit within the selected batch dates');
  }
  if (await Enrollment.countDocuments({ batchId: batch._id, status: 'active' }) >= batch.capacity) throw new AppError(409, 'Batch capacity has been reached');
  const enrollment = await Enrollment.create({ ...input, admissionDate: input.admissionDate || new Date() });
  await audit(req, 'student.enrolled', 'Enrollment', enrollment._id, { studentId: student._id, batchId: batch._id });
  await enqueueNotificationSafely({
    eventKey: `admission:${enrollment._id}`,
    category: 'admission',
    title: 'Admission confirmed',
    body: `You have been enrolled in ${course.name} — ${batch.name}.`,
    data: { route: '/student/dashboard', enrollmentId: String(enrollment._id) },
    templateKey: 'admission_confirmation',
    recipients: [student],
  });
  return sendData(res, enrollment, 201);
}));
router.patch('/enrollments/:enrollmentId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.enrollmentId);
  const input = z.object({ status: z.enum(['active', 'completed', 'withdrawn']) }).strict().parse(req.body);
  const current = await Enrollment.findById(req.params.enrollmentId);
  if (!current) throw new AppError(404, 'Enrollment not found');
  if (input.status === 'active' && current.status !== 'active') {
    const [batch, student, course] = await Promise.all([
      Batch.findOne({ _id: current.batchId, status: { $in: ['upcoming', 'active'] } }),
      User.findOne({ _id: current.studentId, role: 'student', isActive: true }),
      Course.findOne({ _id: current.courseId, status: 'active' }),
    ]);
    if (!batch || !student || !course) throw new AppError(409, 'Student, course, or batch is not eligible for reactivation');
    if (!batch || await Enrollment.countDocuments({ batchId: current.batchId, status: 'active' }) >= batch.capacity) {
      throw new AppError(409, 'Batch capacity has been reached');
    }
  }
  const enrollment = await Enrollment.findByIdAndUpdate(req.params.enrollmentId, { $set: input }, { returnDocument: 'after', runValidators: true });
  if (!enrollment) throw new AppError(404, 'Enrollment not found');
  await audit(req, 'enrollment.updated', 'Enrollment', enrollment._id, { status: input.status });
  return sendData(res, enrollment);
}));

router.get('/teacher-assignments', ownerOnly, asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.teacherId) filter.teacherId = req.query.teacherId;
  if (req.query.batchId) filter.batchId = req.query.batchId;
  const result = await paginated(TeacherAssignment, filter, req, 'teacherId batchId subjectId');
  return sendData(res, result.records, 200, result.meta);
}));
router.post('/teacher-assignments', ownerOnly, asyncHandler(async (req, res) => {
  const input = z.object({ teacherId: id, batchId: id, subjectId: id }).strict().parse(req.body);
  const [teacher, batch, subject] = await Promise.all([
    User.findOne({ _id: input.teacherId, role: 'teacher', isActive: true }),
    Batch.findOne({ _id: input.batchId, status: { $in: ['upcoming', 'active'] } }),
    Subject.findOne({ _id: input.subjectId, status: 'active' }),
  ]);
  if (!teacher) throw new AppError(400, 'Teacher account is unavailable');
  if (!batch || !subject || String(batch.courseId) !== String(subject.courseId)) {
    throw new AppError(400, 'Subject must belong to the batch course');
  }
  const assignment = await TeacherAssignment.create(input);
  await audit(req, 'teacher.assigned', 'TeacherAssignment', assignment._id);
  return sendData(res, assignment, 201);
}));
router.patch('/teacher-assignments/:assignmentId', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.assignmentId);
  const input = z.object({ status }).strict().parse(req.body);
  const assignment = await TeacherAssignment.findById(req.params.assignmentId);
  if (!assignment) throw new AppError(404, 'Assignment not found');
  if (input.status === 'active' && assignment.status !== 'active') {
    const [teacher, batch, subject] = await Promise.all([
      User.exists({ _id: assignment.teacherId, role: 'teacher', isActive: true }),
      Batch.findOne({ _id: assignment.batchId, status: { $in: ['upcoming', 'active'] } }),
      Subject.findOne({ _id: assignment.subjectId, status: 'active' }),
    ]);
    if (!teacher || !batch || !subject || String(batch.courseId) !== String(subject.courseId)) {
      throw new AppError(409, 'Teacher, batch, or subject is not eligible for reactivation');
    }
  }
  assignment.status = input.status;
  await assignment.save();
  await audit(req, 'teacher-assignment.updated', 'TeacherAssignment', assignment._id, { status: input.status });
  return sendData(res, assignment);
}));

// Record-level profile access: learners can only see themselves; teachers only see assigned groups.
router.get('/students/:studentId', asyncHandler(async (req, res) => {
  assertId(req.params.studentId);
  if (req.user.role === 'student' && String(req.user.id) !== req.params.studentId) throw new AppError(403, 'You can only view your own student record');
  if (!['owner', 'teacher', 'student'].includes(req.user.role)) throw new AppError(403, 'Access denied');
  if (req.user.role === 'teacher') {
    const assignedBatches = await TeacherAssignment.distinct('batchId', { teacherId: req.user.id, status: 'active' });
    if (!(await Enrollment.exists({ studentId: req.params.studentId, batchId: { $in: assignedBatches }, status: 'active' }))) throw new AppError(403, 'Student is outside your assigned batches');
  }
  const [user, profile, enrollments] = await Promise.all([
    User.findOne({ _id: req.params.studentId, role: 'student' }).select('name loginId role isActive createdAt'),
    StudentProfile.findOne({ userId: req.params.studentId }),
    Enrollment.find({ studentId: req.params.studentId }).populate('courseId', 'name').populate('batchId', 'name startDate endDate status').sort({ admissionDate: -1 }),
  ]);
  if (!user) throw new AppError(404, 'Student not found');
  return sendData(res, { user, profile, enrollments });
}));
router.get('/teachers/:teacherId', asyncHandler(async (req, res) => {
  assertId(req.params.teacherId);
  if (req.user.role === 'teacher' && String(req.user.id) !== req.params.teacherId) throw new AppError(403, 'You can only view your own teacher record');
  if (!['owner', 'teacher', 'student'].includes(req.user.role)) throw new AppError(403, 'Access denied');
  const [user, profile, assignments] = await Promise.all([
    User.findOne({ _id: req.params.teacherId, role: 'teacher' }).select('name loginId role isActive createdAt'),
    TeacherProfile.findOne({ userId: req.params.teacherId }),
    TeacherAssignment.find({ teacherId: req.params.teacherId, status: 'active' }).populate('batchId', 'name courseId').populate('subjectId', 'name'),
  ]);
  if (!user) throw new AppError(404, 'Teacher not found');
  if (req.user.role === 'student') {
    const active = await Enrollment.findOne({ studentId: req.user.id, status: 'active' }).select('batchId');
    if (!active || !assignments.some((item) => String(item.batchId?._id) === String(active.batchId))) {
      throw new AppError(403, 'Teacher is not assigned to your current batch');
    }
  }
  return sendData(res, { user, profile, assignments });
}));
router.patch('/students/:studentId/profile', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.studentId);
  const input = profileSchema.partial().parse(req.body);
  if (!(await User.exists({ _id: req.params.studentId, role: 'student' }))) throw new AppError(404, 'Student not found');
  const profile = await StudentProfile.findOneAndUpdate({ userId: req.params.studentId }, { $set: input }, { returnDocument: 'after', upsert: true, runValidators: true });
  await audit(req, 'student-profile.updated', 'StudentProfile', profile._id);
  return sendData(res, profile);
}));
router.patch('/teachers/:teacherId/profile', ownerOnly, asyncHandler(async (req, res) => {
  assertId(req.params.teacherId);
  const input = profileSchema.partial().omit({ dateOfBirth: true, gender: true, admissionDate: true }).parse(req.body);
  if (!(await User.exists({ _id: req.params.teacherId, role: 'teacher' }))) throw new AppError(404, 'Teacher not found');
  const profile = await TeacherProfile.findOneAndUpdate({ userId: req.params.teacherId }, { $set: input }, { returnDocument: 'after', upsert: true, runValidators: true });
  await audit(req, 'teacher-profile.updated', 'TeacherProfile', profile._id);
  return sendData(res, profile);
}));

router.get('/my-record', asyncHandler(async (req, res) => {
  if (req.user.role === 'student') {
    const [profile, enrollments] = await Promise.all([
      StudentProfile.findOne({ userId: req.user.id }),
      Enrollment.find({ studentId: req.user.id }).populate('courseId', 'name description duration durationUnit').populate('batchId', 'name startDate endDate startTime endTime status'),
    ]);
    return sendData(res, { user: userView(req.user), profile, enrollments });
  }
  if (req.user.role === 'teacher') {
    const [profile, assignments] = await Promise.all([
      TeacherProfile.findOne({ userId: req.user.id }),
      TeacherAssignment.find({ teacherId: req.user.id }).populate({ path: 'batchId', populate: { path: 'courseId', select: 'name' } }).populate('subjectId', 'name'),
    ]);
    return sendData(res, { user: userView(req.user), profile, assignments });
  }
  return sendData(res, { user: userView(req.user) });
}));
router.get('/teacher/students', allowRoles('teacher'), asyncHandler(async (req, res) => {
  const batchIds = await TeacherAssignment.distinct('batchId', { teacherId: req.user.id, status: 'active' });
  const enrollments = await Enrollment.find({ batchId: { $in: batchIds }, status: 'active' })
    .populate('studentId', 'name loginId isActive')
    .populate('batchId', 'name courseId')
    .sort({ admissionDate: -1 });
  return sendData(res, enrollments);
}));
router.get('/teacher/batches', allowRoles('teacher'), asyncHandler(async (req, res) => {
  const assignments = await TeacherAssignment.find({ teacherId: req.user.id, status: 'active' })
    .populate({ path: 'batchId', populate: { path: 'courseId', select: 'name' } })
    .populate('subjectId', 'name');
  return sendData(res, assignments);
}));

// Content staff may only manage announcements; institute configuration stays Owner-only.
router.get('/announcements/target-batches', ownerAdmin, asyncHandler(async (_req, res) => {
  const batches = await Batch.find({ status: { $in: ['upcoming', 'active'] } }).select('name').sort({ name: 1 }).limit(500);
  return sendData(res, batches.map((batch) => ({ id: String(batch._id), name: batch.name })));
}));
router.get('/announcements', asyncHandler(async (req, res) => {
  const filter = await announcementFilterForUser(req.user);
  const result = await paginated(Announcement, filter, req);
  return sendData(res, result.records, 200, result.meta);
}));

const announcementInput = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(1).max(3000),
  isPublished: z.boolean().optional(),
  targetRoles: z.array(z.enum(['owner', 'admin', 'teacher', 'student'])).min(1).max(4)
    .refine((roles) => new Set(roles).size === roles.length, 'Target roles must be unique').optional(),
  batchIds: z.array(id).max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Target batches must be unique').optional(),
}).strict();

async function validateAnnouncementAudience(input, actorRole) {
  const targetRoles = input.targetRoles || ['teacher', 'student'];
  const batchIds = input.batchIds || [];
  if (actorRole === 'admin' && targetRoles.some((role) => role === 'owner' || role === 'admin')) {
    throw new AppError(403, 'Admin announcements may only target Teachers and Students');
  }
  if (batchIds.length && !targetRoles.some((role) => role === 'teacher' || role === 'student')) {
    throw new AppError(400, 'Batch targeting requires a Teacher or Student audience');
  }
  if (batchIds.length) {
    const activeCount = await Batch.countDocuments({ _id: { $in: batchIds }, status: { $in: ['upcoming', 'active'] } });
    if (activeCount !== batchIds.length) throw new AppError(400, 'Every target batch must be active or upcoming');
  }
  return { targetRoles, batchIds };
}

router.post('/announcements', ownerAdmin, asyncHandler(async (req, res) => {
  const input = announcementInput.parse(req.body);
  const audience = await validateAnnouncementAudience(input, req.user.role);
  const announcement = await Announcement.create({
    ...input,
    ...audience,
    notificationVersion: input.isPublished ? 1 : 0,
    createdBy: req.user._id,
  });
  await audit(req, 'announcement.created', 'Announcement', announcement._id);
  if (announcement.isPublished) await notifyAnnouncementAudience(announcement);
  return sendData(res, announcement, 201);
}));
router.patch('/announcements/:announcementId', ownerAdmin, asyncHandler(async (req, res) => {
  assertId(req.params.announcementId);
  const input = announcementInput.partial().refine((data) => Object.keys(data).length > 0, 'At least one field is required').parse(req.body);
  const announcement = await Announcement.findById(req.params.announcementId);
  if (!announcement) throw new AppError(404, 'Announcement not found');
  const wasPublished = announcement.isPublished;
  const changedContent = ['title', 'body', 'targetRoles', 'batchIds'].some((key) => input[key] !== undefined);
  const audience = await validateAnnouncementAudience({
    targetRoles: input.targetRoles ?? announcement.targetRoles,
    batchIds: input.batchIds ?? announcement.batchIds,
  }, req.user.role);
  Object.assign(announcement, input, audience);
  const shouldNotify = announcement.isPublished && (!wasPublished || changedContent);
  if (shouldNotify) announcement.notificationVersion += 1;
  await announcement.save();
  await audit(req, 'announcement.updated', 'Announcement', announcement._id);
  if (shouldNotify) await notifyAnnouncementAudience(announcement);
  return sendData(res, announcement);
}));

async function notifyAnnouncementAudience(announcement) {
  try {
    const recipients = await announcementRecipients(announcement);
    await enqueueNotificationSafely({
      eventKey: `announcement:${announcement._id}:${announcement.notificationVersion}`,
      category: 'announcement',
      title: announcement.title,
      body: announcement.body,
      data: { route: '/dashboard', announcementId: String(announcement._id) },
      templateKey: 'announcement',
      recipients,
    });
  } catch (error) {
    console.error('Announcement notification audience could not be resolved', {
      announcementId: String(announcement._id),
      errorCode: String(error.code || error.name || 'unknown').slice(0, 40),
    });
  }
}
router.delete('/announcements/:announcementId', ownerAdmin, asyncHandler(async (req, res) => {
  assertId(req.params.announcementId);
  const announcement = await Announcement.findByIdAndDelete(req.params.announcementId);
  if (!announcement) throw new AppError(404, 'Announcement not found');
  await audit(req, 'announcement.deleted', 'Announcement', announcement._id);
  return sendData(res, { message: 'Announcement deleted' });
}));
router.get('/institute/settings', ownerOnly, asyncHandler(async (_req, res) => {
  const settings = await InstituteSetting.find().sort({ key: 1 });
  return sendData(res, settings);
}));
router.put('/institute/settings', ownerOnly, asyncHandler(async (req, res) => {
  const allowed = ['description', 'logoUrl', 'email', 'phone', 'address', 'tagline', 'branding'];
  const input = z.record(z.unknown()).refine((data) => Object.keys(data).length > 0 && Object.keys(data).every((key) => allowed.includes(key)), 'Only supported institute settings may be changed').parse(req.body);
  const values = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string' && value.length > 2000) throw new AppError(400, `Setting "${key}" is too long`);
    values[key] = value;
  }
  const results = await Promise.all(Object.entries(values).map(([key, value]) => InstituteSetting.findOneAndUpdate(
    { key }, { $set: { value, updatedBy: req.user._id } }, { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  )));
  await audit(req, 'institute-settings.updated', 'InstituteSetting', undefined, { keys: Object.keys(values) });
  return sendData(res, results);
}));
router.get('/audit-logs', ownerOnly, asyncHandler(async (req, res) => {
  const result = await paginated(AuditLog, {}, req, 'actorId');
  return sendData(res, result.records, 200, result.meta);
}));

const websiteContentKeys = ['homepageHeadline', 'homepageDescription', 'admissionsNotice', 'aboutIntroduction'];
router.get('/website-content', ownerAdmin, asyncHandler(async (_req, res) => {
  const records = await WebsiteContent.find().sort({ key: 1 });
  return sendData(res, records);
}));
router.put('/website-content/:key', ownerAdmin, asyncHandler(async (req, res) => {
  if (!websiteContentKeys.includes(req.params.key)) throw new AppError(400, 'Website content key is not editable');
  const input = z.object({
    value: z.string().trim().max(2000),
    isPublished: z.boolean(),
  }).strict().parse(req.body);
  const content = await WebsiteContent.findOneAndUpdate(
    { key: req.params.key },
    { $set: { ...input, updatedBy: req.user._id } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
  await audit(req, 'website-content.updated', 'WebsiteContent', content._id, { key: content.key, isPublished: content.isPublished });
  return sendData(res, content);
}));

router.post('/media/sign-upload', ownerAdmin, asyncHandler(async (req, res) => {
  if (!cloudinaryConfigured) throw new AppError(503, 'Image storage is not configured');
  const input = z.object({ area: z.enum(['profiles', 'branding']) }).strict().parse(req.body);
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = `vci-institute/${input.area}`;
  const params = { folder, timestamp, allowed_formats: 'jpg,png,webp' };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
  return sendData(res, {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    signature,
    timestamp,
    folder,
    allowedFormats: params.allowed_formats,
  });
}));

export default router;
