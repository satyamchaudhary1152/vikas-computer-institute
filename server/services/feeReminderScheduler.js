import FeeAccount from '../models/FeeAccount.js';
import User from '../models/User.js';
import Enrollment from '../models/Enrollment.js';
import { enqueueNotificationSafely } from './notificationEvents.js';

function utcDay(value) {
  const date = new Date(value);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function amountInRupees(paise) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
}

export async function enqueueFeeReminders(now = new Date()) {
  const daysBefore = Number(process.env.FEE_REMINDER_DAYS_BEFORE || 3);
  if (!Number.isInteger(daysBefore) || daysBefore < 1 || daysBefore > 30) {
    throw new Error('FEE_REMINDER_DAYS_BEFORE must be an integer from 1 to 30');
  }
  const accounts = await FeeAccount.find().select('studentId enrollmentId installments payments').limit(10000).lean();
  const activeEnrollmentIds = new Set((await Enrollment.distinct('_id', {
    _id: { $in: accounts.map((account) => account.enrollmentId).filter(Boolean) },
    status: 'active',
  })).map(String));
  const studentIds = [...new Set(accounts.map((account) => String(account.studentId)))];
  const students = await User.find({ _id: { $in: studentIds }, role: 'student', isActive: true }).select('_id name');
  const studentById = new Map(students.map((student) => [String(student._id), student]));
  let queued = 0;
  const today = utcDay(now);
  for (const account of accounts) {
    if (!activeEnrollmentIds.has(String(account.enrollmentId))) continue;
    const student = studentById.get(String(account.studentId));
    if (!student) continue;
    for (let index = 0; index < account.installments.length; index += 1) {
      const installment = account.installments[index];
      const paid = account.payments
        .filter((payment) => payment.installmentIndex === index)
        .reduce((sum, payment) => sum + payment.amountPaise, 0);
      const balance = installment.amountPaise - paid;
      if (balance <= 0) continue;
      const daysUntil = Math.round((utcDay(installment.dueDate) - today) / 86400000);
      const stage = daysUntil === daysBefore ? `before-${daysBefore}` : daysUntil === 0 ? 'due-today' : daysUntil < 0 ? 'overdue' : '';
      if (!stage) continue;
      const date = new Date(installment.dueDate).toISOString().slice(0, 10);
      const eventKey = `fee-reminder:${account._id}:${index}:${stage}:${date}`;
      const dueText = daysUntil > 0 ? `is due on ${date}` : daysUntil === 0 ? 'is due today' : `was due on ${date}`;
      const result = await enqueueNotificationSafely({
        eventKey,
        category: 'fees',
        title: 'Fee reminder',
        body: `Your installment "${installment.label}" balance of ${amountInRupees(balance)} ${dueText}.`,
        data: { route: '/student/fees', installmentIndex: index, amount: balance / 100, dueDate: date },
        templateKey: 'fee_reminder',
        recipients: [student],
      });
      queued += result.created || 0;
    }
  }
  return { queued };
}
