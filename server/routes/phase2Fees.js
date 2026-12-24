import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { requireAuth, requirePasswordChanged, allowRoles } from '../middleware/requireAuth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/responses.js';
import { audit } from '../services/audit.js';
import { assertObjectId, assertStudentEnrollment } from '../services/phase2Access.js';
import FeeStructure from '../models/FeeStructure.js';
import FeeAccount from '../models/FeeAccount.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import { enqueueNotificationSafely } from '../services/notificationEvents.js';

const router = Router();
router.use(requireAuth, requirePasswordChanged);

function toPaise(amount) {
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) throw new AppError(400, 'Fee amounts must be positive values with at most two decimal places');
  return paise;
}

const money = z.number().positive().max(100000000).refine((value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-8, 'Use at most two decimal places');
const installmentInput = z.object({
  label: z.string().trim().min(1).max(100),
  amount: money,
  dueDate: z.coerce.date(),
}).strict();

router.get('/fee-structures', allowRoles('owner'), asyncHandler(async (_req, res) => {
  const structures = await FeeStructure.find().populate('courseId', 'name status').sort({ updatedAt: -1 });
  return sendData(res, structures.map((item) => ({
    id: item.id,
    courseId: item.courseId,
    totalAmount: item.totalAmountPaise / 100,
    installments: item.installments.map((entry) => ({ id: entry.id, label: entry.label, amount: entry.amountPaise / 100, dueDate: entry.dueDate })),
    updatedAt: item.updatedAt,
  })));
}));

router.put('/fee-structures', allowRoles('owner'), asyncHandler(async (req, res) => {
  const input = z.object({
    courseId: z.string().refine(mongoose.isValidObjectId),
    totalAmount: money,
    installments: z.array(installmentInput).min(1).max(24),
  }).strict().parse(req.body);
  if (!(await Course.exists({ _id: input.courseId, status: 'active' }))) throw new AppError(400, 'Selected course is missing or inactive');
  const totalAmountPaise = toPaise(input.totalAmount);
  const installments = input.installments.map((item) => ({ label: item.label, amountPaise: toPaise(item.amount), dueDate: item.dueDate }));
  if (installments.reduce((sum, item) => sum + item.amountPaise, 0) !== totalAmountPaise) {
    throw new AppError(400, 'Installment amounts must equal the total course fee');
  }
  const structure = await FeeStructure.findOneAndUpdate(
    { courseId: input.courseId },
    { $set: { totalAmountPaise, installments, updatedBy: req.user._id } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
  await audit(req, 'fee-structure.updated', 'FeeStructure', structure._id, { courseId: input.courseId });
  return sendData(res, {
    id: structure.id, courseId: input.courseId, totalAmount: structure.totalAmountPaise / 100,
    installments: structure.installments.map((entry) => ({ id: entry.id, label: entry.label, amount: entry.amountPaise / 100, dueDate: entry.dueDate })),
  });
}));

router.post('/fee-accounts', allowRoles('owner'), asyncHandler(async (req, res) => {
  const input = z.object({ enrollmentId: z.string().refine(mongoose.isValidObjectId) }).strict().parse(req.body);
  const enrollment = await Enrollment.findOne({ _id: input.enrollmentId, status: 'active' });
  if (!enrollment) throw new AppError(404, 'Active enrollment not found');
  if (await FeeAccount.exists({ enrollmentId: enrollment._id })) throw new AppError(409, 'Fee account already exists for this enrollment');
  const structure = await FeeStructure.findOne({ courseId: enrollment.courseId });
  if (!structure) throw new AppError(409, 'Configure a fee structure for this course first');
  const account = await FeeAccount.create({
    enrollmentId: enrollment._id, studentId: enrollment.studentId, courseId: enrollment.courseId, batchId: enrollment.batchId,
    totalAmountPaise: structure.totalAmountPaise,
    installments: structure.installments.map(({ label, amountPaise, dueDate }) => ({ label, amountPaise, dueDate })),
  });
  await audit(req, 'fee-account.created', 'FeeAccount', account._id, { enrollmentId: enrollment._id });
  return sendData(res, account, 201);
}));

router.get('/fee-accounts', allowRoles('owner', 'student'), asyncHandler(async (req, res) => {
  const filter = req.user.role === 'student' ? { studentId: req.user._id } : {};
  const accounts = await FeeAccount.find(filter)
    .populate('studentId', 'name loginId')
    .populate('courseId', 'name')
    .populate('batchId', 'name')
    .sort({ createdAt: -1 }).limit(500);
  return sendData(res, accounts.map((account) => ({
    ...account.toObject(),
    totalAmount: account.totalAmountPaise / 100,
    paidAmount: account.payments.reduce((sum, payment) => sum + payment.amountPaise, 0) / 100,
    balance: (account.totalAmountPaise - account.payments.reduce((sum, payment) => sum + payment.amountPaise, 0)) / 100,
    installments: account.installments.map((item, index) => {
      const paid = account.payments.filter((payment) => payment.installmentIndex === index).reduce((sum, payment) => sum + payment.amountPaise, 0);
      return { ...item.toObject(), amount: item.amountPaise / 100, paidAmount: paid / 100, balance: (item.amountPaise - paid) / 100 };
    }),
    payments: account.payments.map((payment) => ({ ...payment.toObject(), amount: payment.amountPaise / 100 })),
  })));
}));

router.get('/payment-accounts', allowRoles('teacher'), asyncHandler(async (req, res) => {
  const batches = await TeacherAssignment.distinct('batchId', { teacherId: req.user._id, status: 'active' });
  const enrollments = await Enrollment.find({ batchId: { $in: batches }, status: 'active' }).distinct('_id');
  const accounts = await FeeAccount.find({ batchId: { $in: batches }, enrollmentId: { $in: enrollments } })
    .populate('studentId', 'name loginId').populate('batchId', 'name').sort({ createdAt: -1 }).limit(500);
  return sendData(res, accounts.map((account) => ({
    id: account.id,
    student: account.studentId,
    batch: account.batchId,
    installments: account.installments.map((item, index) => {
      const paid = account.payments.filter((payment) => payment.installmentIndex === index).reduce((sum, payment) => sum + payment.amountPaise, 0);
      return { index, label: item.label, dueDate: item.dueDate, balance: Math.max(0, item.amountPaise - paid) / 100 };
    }).filter((item) => item.balance > 0),
  })));
}));

router.post('/payments', allowRoles('owner', 'teacher'), asyncHandler(async (req, res) => {
  const input = z.object({
    feeAccountId: z.string().refine(mongoose.isValidObjectId),
    installmentIndex: z.number().int().min(0).max(23),
    amount: money,
    method: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'other']),
    otherMethod: z.string().trim().max(60).optional(),
    reference: z.string().trim().max(120).optional(),
    requestKey: z.string().trim().min(16).max(100),
  }).strict().parse(req.body);
  if (input.method === 'other' && !input.otherMethod) throw new AppError(400, 'Specify the payment method');
  if (input.method !== 'other' && input.otherMethod) throw new AppError(400, 'An additional method label is only valid for Other');
  const account = await FeeAccount.findById(input.feeAccountId);
  if (!account) throw new AppError(404, 'Fee account not found');
  if (input.installmentIndex >= account.installments.length) throw new AppError(400, 'Installment does not exist');
  if (req.user.role === 'teacher') {
    await assertStudentEnrollment(account.studentId, account.batchId);
    if (!(await TeacherAssignment.exists({ teacherId: req.user._id, batchId: account.batchId, status: 'active' }))) {
      throw new AppError(403, 'Student is outside your assigned batches');
    }
  }
  const amountPaise = toPaise(input.amount);
  const paidTotal = { $sum: { $map: { input: { $ifNull: ['$payments', []] }, as: 'payment', in: '$$payment.amountPaise' } } };
  const paidInstallment = {
    $sum: {
      $map: {
        input: { $ifNull: ['$payments', []] },
        as: 'payment',
        in: { $cond: [{ $eq: ['$$payment.installmentIndex', input.installmentIndex] }, '$$payment.amountPaise', 0] },
      },
    },
  };
  const installmentAmount = { $arrayElemAt: ['$installments.amountPaise', input.installmentIndex] };
  const payment = {
    receiptNo: `VCI-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`,
    requestKey: input.requestKey,
    installmentIndex: input.installmentIndex,
    amountPaise,
    method: input.method,
    otherMethod: input.otherMethod || '',
    reference: input.reference || '',
    recordedBy: req.user._id,
    recordedAt: new Date(),
  };
  const result = await FeeAccount.updateOne({
    _id: account._id,
    'payments.requestKey': { $ne: input.requestKey },
    $expr: {
      $and: [
        { $lte: [{ $add: [paidTotal, amountPaise] }, '$totalAmountPaise'] },
        { $lte: [{ $add: [paidInstallment, amountPaise] }, installmentAmount] },
      ],
    },
  }, { $push: { payments: payment } });
  if (result.modifiedCount !== 1) {
    const current = await FeeAccount.findById(account._id).select('payments');
    if (current?.payments.some((item) => item.requestKey === input.requestKey)) throw new AppError(409, 'This payment request has already been recorded');
    throw new AppError(409, 'Payment exceeds the outstanding installment balance');
  }
  await audit(req, 'fee-payment.recorded', 'FeeAccount', account._id, { receiptNo: payment.receiptNo, amountPaise, studentId: account.studentId });
  await enqueueNotificationSafely({
    eventKey: `fee-payment:${account._id}:${input.requestKey}`,
    category: 'fees',
    title: 'Fee payment received',
    body: `Your payment of ₹${amountPaise / 100} was received. Receipt: ${payment.receiptNo}.`,
    data: { route: '/student/fees', receiptNo: payment.receiptNo, amount: amountPaise / 100 },
    templateKey: 'fee_payment_confirmation',
    recipients: [{ _id: account.studentId }],
  });
  return sendData(res, { ...payment, amount: amountPaise / 100, feeAccountId: account._id }, 201);
}));

router.get('/reports', allowRoles('owner'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.courseId) { assertObjectId(req.query.courseId); filter.courseId = req.query.courseId; }
  if (req.query.batchId) { assertObjectId(req.query.batchId); filter.batchId = req.query.batchId; }
  const accounts = await FeeAccount.find(filter).populate('studentId', 'name loginId').populate('courseId', 'name').populate('batchId', 'name').limit(2000);
  let totalPaise = 0;
  let paidPaise = 0;
  let overduePaise = 0;
  const now = new Date();
  const records = accounts.map((account) => {
    const paid = account.payments.reduce((sum, item) => sum + item.amountPaise, 0);
    const overdue = account.installments.reduce((sum, item, index) => {
      const installmentPaid = account.payments.filter((payment) => payment.installmentIndex === index).reduce((total, payment) => total + payment.amountPaise, 0);
      return sum + (item.dueDate < now ? Math.max(0, item.amountPaise - installmentPaid) : 0);
    }, 0);
    totalPaise += account.totalAmountPaise;
    paidPaise += paid;
    overduePaise += overdue;
    return { accountId: account._id, student: account.studentId, course: account.courseId, batch: account.batchId, total: account.totalAmountPaise / 100, paid: paid / 100, balance: (account.totalAmountPaise - paid) / 100, overdue: overdue / 100 };
  });
  return sendData(res, { totals: { total: totalPaise / 100, paid: paidPaise / 100, balance: (totalPaise - paidPaise) / 100, overdue: overduePaise / 100 }, records });
}));

export default router;
