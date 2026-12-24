import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, requirePasswordChanged, allowRoles } from '../middleware/requireAuth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/responses.js';
import { audit } from '../services/audit.js';
import { assertBatchSubjectAccess, assertObjectId, assignedBatches, assertStudentEnrollment } from '../services/phase2Access.js';
import Attendance from '../models/Attendance.js';
import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';

const router = Router();
router.use(requireAuth, requirePasswordChanged);

function utcDay(value) {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new AppError(400, 'Attendance date is invalid');
  return date;
}

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const markSchema = z.object({
  batchId: z.string().refine(mongoose.isValidObjectId),
  subjectId: z.string().refine(mongoose.isValidObjectId),
  studentId: z.string().refine(mongoose.isValidObjectId),
  date: daySchema,
  status: z.enum(['present', 'absent', 'leave']),
  notes: z.string().trim().max(500).optional(),
}).strict();

router.get('/attendance', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'student') filter.studentId = req.user._id;
  if (req.query.batchId) {
    assertObjectId(req.query.batchId);
    if (req.user.role === 'teacher' && !(await TeacherAssignment.exists({ teacherId: req.user._id, batchId: req.query.batchId, status: 'active' }))) {
      throw new AppError(403, 'Batch is outside your active assignments');
    }
    filter.batchId = req.query.batchId;
  } else if (req.user.role === 'teacher') {
    filter.batchId = { $in: await assignedBatches(req.user._id) };
  } else if (req.user.role === 'student') {
    filter.batchId = { $in: await Enrollment.distinct('batchId', { studentId: req.user._id }) };
  }
  if (req.query.studentId) {
    assertObjectId(req.query.studentId);
    if (req.user.role === 'student' && String(req.user._id) !== req.query.studentId) throw new AppError(403, 'You can only view your own attendance');
    filter.studentId = req.query.studentId;
  }
  if (req.query.date) {
    const day = utcDay(daySchema.parse(req.query.date));
    filter.date = day;
  } else if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) filter.date.$gte = utcDay(daySchema.parse(req.query.from));
    if (req.query.to) {
      const end = utcDay(daySchema.parse(req.query.to));
      end.setUTCDate(end.getUTCDate() + 1);
      filter.date.$lt = end;
    }
    if (filter.date.$gte && filter.date.$lt && filter.date.$gte >= filter.date.$lt) throw new AppError(400, 'Attendance date range is invalid');
  }
  const records = await Attendance.find(filter)
    .populate('studentId', 'name loginId')
    .populate('batchId', 'name')
    .populate('subjectId', 'name')
    .sort({ date: -1, createdAt: -1 }).limit(500);
  return sendData(res, records);
}));

router.post('/attendance', allowRoles('teacher'), asyncHandler(async (req, res) => {
  const input = markSchema.parse(req.body);
  await assertBatchSubjectAccess(req.user, input.batchId, input.subjectId);
  await assertStudentEnrollment(input.studentId, input.batchId);
  const date = utcDay(input.date);
  if (await Attendance.exists({ studentId: input.studentId, batchId: input.batchId, subjectId: input.subjectId, date })) {
    throw new AppError(409, 'Attendance has already been recorded for this student, subject, and date');
  }
  const attendance = await Attendance.create({ ...input, date, markedBy: req.user._id });
  await audit(req, 'attendance.marked', 'Attendance', attendance._id, { status: input.status, batchId: input.batchId, subjectId: input.subjectId });
  return sendData(res, attendance, 201);
}));

router.patch('/attendance/:attendanceId', allowRoles('owner', 'teacher'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.attendanceId);
  const input = z.object({ status: z.enum(['present', 'absent', 'leave']), notes: z.string().trim().max(500).optional() }).strict().parse(req.body);
  const attendance = await Attendance.findById(req.params.attendanceId);
  if (!attendance) throw new AppError(404, 'Attendance record not found');
  if (req.user.role === 'teacher') await assertBatchSubjectAccess(req.user, attendance.batchId, attendance.subjectId);
  const previous = { status: attendance.status, notes: attendance.notes };
  attendance.status = input.status;
  if (input.notes !== undefined) attendance.notes = input.notes;
  await attendance.save();
  await audit(req, 'attendance.corrected', 'Attendance', attendance._id, { previous, current: { status: attendance.status, notes: attendance.notes } });
  return sendData(res, attendance);
}));

router.get('/attendance/summary', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'student') filter.studentId = req.user._id;
  if (req.query.studentId) {
    assertObjectId(req.query.studentId);
    if (req.user.role === 'student' && String(req.user._id) !== req.query.studentId) throw new AppError(403, 'You can only view your own attendance');
    filter.studentId = req.query.studentId;
  }
  if (req.query.batchId) {
    assertObjectId(req.query.batchId);
    if (req.user.role === 'teacher' && !(await TeacherAssignment.exists({ teacherId: req.user._id, batchId: req.query.batchId, status: 'active' }))) {
      throw new AppError(403, 'Batch is outside your active assignments');
    }
    filter.batchId = req.query.batchId;
  } else if (req.user.role === 'teacher') filter.batchId = { $in: await assignedBatches(req.user._id) };
  if (req.query.from || req.query.to) {
    filter.date = {};
    if (req.query.from) filter.date.$gte = utcDay(daySchema.parse(req.query.from));
    if (req.query.to) {
      const end = utcDay(daySchema.parse(req.query.to));
      end.setUTCDate(end.getUTCDate() + 1);
      filter.date.$lt = end;
    }
    if (filter.date.$gte && filter.date.$lt && filter.date.$gte >= filter.date.$lt) throw new AppError(400, 'Attendance date range is invalid');
  }
  const rows = await Attendance.aggregate([
    { $match: filter },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const totals = { present: 0, absent: 0, leave: 0 };
  for (const row of rows) totals[row._id] = row.count;
  const recorded = totals.present + totals.absent + totals.leave;
  return sendData(res, { ...totals, recorded, percentage: recorded ? Math.round((totals.present / recorded) * 10000) / 100 : 0 });
}));

export default router;
