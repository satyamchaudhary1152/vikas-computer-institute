import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';
import Enrollment from '../models/Enrollment.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import Batch from '../models/Batch.js';
import Subject from '../models/Subject.js';

export function assertObjectId(value) {
  if (!mongoose.isValidObjectId(value)) throw new AppError(400, 'Invalid record ID');
}

export async function assignedBatches(userId) {
  return TeacherAssignment.distinct('batchId', { teacherId: userId, status: 'active' });
}

export async function enrolledBatches(userId) {
  return Enrollment.distinct('batchId', { studentId: userId, status: 'active' });
}

export async function assertStudentEnrollment(studentId, batchId) {
  if (!(await Enrollment.exists({ studentId, batchId, status: 'active' }))) {
    throw new AppError(403, 'Student is not actively enrolled in this batch');
  }
}

export async function assertBatchSubjectAccess(user, batchId, subjectId) {
  const [batch, subject] = await Promise.all([Batch.findById(batchId).select('courseId'), Subject.findById(subjectId).select('courseId')]);
  if (!batch || !subject) throw new AppError(404, 'Batch or subject not found');
  if (String(batch.courseId) !== String(subject.courseId)) throw new AppError(400, 'Subject does not belong to this batch course');
  if (user.role === 'owner') return;
  if (user.role === 'teacher' && await TeacherAssignment.exists({
    teacherId: user._id, batchId, subjectId, status: 'active',
  })) return;
  if (user.role === 'student' && await Enrollment.exists({ studentId: user._id, batchId, status: 'active' })) return;
  throw new AppError(403, 'You do not have access to this batch and subject');
}

export function visibleBatchIds(user) {
  if (user.role === 'owner') return null;
  if (user.role === 'teacher') return assignedBatches(user._id);
  if (user.role === 'student') return enrolledBatches(user._id);
  throw new AppError(403, 'You do not have permission to access this module');
}
