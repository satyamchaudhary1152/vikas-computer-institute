import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, requirePasswordChanged, allowRoles } from '../middleware/requireAuth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/responses.js';
import { audit } from '../services/audit.js';
import { assertBatchSubjectAccess, assertObjectId, assertStudentEnrollment, visibleBatchIds } from '../services/phase2Access.js';
import { readStoredFile, receiveFiles, removeStoredFiles, storeUploads } from '../services/privateStorage.js';
import StudyMaterial from '../models/StudyMaterial.js';
import Assignment from '../models/Assignment.js';
import AssignmentSubmission from '../models/AssignmentSubmission.js';
import TeacherAssignment from '../models/TeacherAssignment.js';
import { notifyActiveStudentsInBatch } from '../services/notificationEvents.js';

const router = Router();
router.use(requireAuth, requirePasswordChanged);

function assertFileIndex(files, rawIndex) {
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index >= files.length) throw new AppError(404, 'Attachment not found');
  return files[index];
}

async function sendFile(res, file) {
  const buffer = await readStoredFile(file);
  const safeName = encodeURIComponent(file.originalName).replace(/['()]/g, escape);
  res.set({
    'Content-Type': file.mimeType,
    'Content-Length': file.size,
    'Content-Disposition': `attachment; filename*=UTF-8''${safeName}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
  return res.send(buffer);
}

router.get('/materials', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  const batches = await visibleBatchIds(req.user);
  const filter = { status: 'active' };
  if (batches) filter.batchId = { $in: batches };
  if (req.query.batchId) {
    assertObjectId(req.query.batchId);
    if (batches && !batches.some((id) => String(id) === req.query.batchId)) throw new AppError(403, 'Batch is outside your access scope');
    filter.batchId = req.query.batchId;
  }
  const materials = await StudyMaterial.find(filter).populate('batchId', 'name').populate('subjectId', 'name').sort({ createdAt: -1 }).limit(500);
  return sendData(res, materials);
}));

router.post('/materials', allowRoles('owner', 'teacher'), receiveFiles.single('file'), asyncHandler(async (req, res) => {
  const input = z.object({
    batchId: z.string().refine(mongoose.isValidObjectId),
    subjectId: z.string().refine(mongoose.isValidObjectId),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).optional(),
  }).strict().parse(req.body);
  if (!req.file) throw new AppError(400, 'A study material file is required');
  await assertBatchSubjectAccess(req.user, input.batchId, input.subjectId);
  const [stored] = await storeUploads([req.file]);
  let material;
  try {
    material = await StudyMaterial.create({ ...input, description: input.description || '', file: stored, createdBy: req.user._id });
  } catch (error) {
    await removeStoredFiles([stored]);
    throw error;
  }
  await audit(req, 'study-material.created', 'StudyMaterial', material._id, { batchId: input.batchId, subjectId: input.subjectId });
  return sendData(res, material, 201);
}));

router.get('/materials/:materialId/file', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.materialId);
  const material = await StudyMaterial.findOne({ _id: req.params.materialId, status: 'active' });
  if (!material) throw new AppError(404, 'Study material not found');
  await assertBatchSubjectAccess(req.user, material.batchId, material.subjectId);
  return sendFile(res, material.file);
}));

router.patch('/materials/:materialId', allowRoles('owner', 'teacher'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.materialId);
  const input = z.object({ status: z.enum(['active', 'archived']) }).strict().parse(req.body);
  const material = await StudyMaterial.findById(req.params.materialId);
  if (!material) throw new AppError(404, 'Study material not found');
  if (req.user.role === 'teacher') {
    await assertBatchSubjectAccess(req.user, material.batchId, material.subjectId);
    if (String(material.createdBy) !== String(req.user._id)) throw new AppError(403, 'You can only manage materials you uploaded');
  }
  material.status = input.status;
  await material.save();
  await audit(req, 'study-material.updated', 'StudyMaterial', material._id, { status: input.status });
  return sendData(res, material);
}));

router.get('/assignments', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  const batches = await visibleBatchIds(req.user);
  const filter = {};
  if (batches) filter.batchId = { $in: batches };
  if (req.query.batchId) {
    assertObjectId(req.query.batchId);
    if (batches && !batches.some((id) => String(id) === req.query.batchId)) throw new AppError(403, 'Batch is outside your access scope');
    filter.batchId = req.query.batchId;
  }
  if (req.user.role === 'student') filter.status = { $in: ['published', 'closed'] };
  const assignments = await Assignment.find(filter)
    .populate('batchId', 'name')
    .populate('subjectId', 'name')
    .populate('createdBy', 'name')
    .sort({ dueAt: 1 }).limit(500);
  return sendData(res, assignments);
}));

router.post('/assignments', allowRoles('teacher'), receiveFiles.array('attachments', 5), asyncHandler(async (req, res) => {
  const input = z.object({
    batchId: z.string().refine(mongoose.isValidObjectId),
    subjectId: z.string().refine(mongoose.isValidObjectId),
    title: z.string().trim().min(2).max(160),
    instructions: z.string().trim().min(1).max(5000),
    dueAt: z.coerce.date(),
    maxScore: z.coerce.number().int().min(1).max(10000),
    status: z.enum(['draft', 'published']).default('published'),
  }).strict().parse(req.body);
  await assertBatchSubjectAccess(req.user, input.batchId, input.subjectId);
  const stored = await storeUploads(req.files || []);
  let assignment;
  try {
    assignment = await Assignment.create({
      ...input,
      notificationVersion: input.status === 'published' ? 1 : 0,
      attachments: stored,
      createdBy: req.user._id,
    });
  } catch (error) {
    await removeStoredFiles(stored);
    throw error;
  }
  await audit(req, 'assignment.created', 'Assignment', assignment._id, { batchId: input.batchId, subjectId: input.subjectId });
  if (assignment.status === 'published') {
    await notifyActiveStudentsInBatch(assignment.batchId, {
      eventKey: `assignment:${assignment._id}:${assignment.notificationVersion}`,
      category: 'academic',
      title: 'New assignment posted',
      body: `${assignment.title} is due ${assignment.dueAt.toISOString().slice(0, 10)}.`,
      data: { route: '/student/assignments', assignmentId: String(assignment._id) },
      templateKey: 'academic_update',
    });
  }
  return sendData(res, assignment, 201);
}));

router.patch('/assignments/:assignmentId', allowRoles('owner', 'teacher'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.assignmentId);
  const input = z.object({ status: z.enum(['draft', 'published', 'closed']) }).strict().parse(req.body);
  const assignment = await Assignment.findById(req.params.assignmentId);
  if (!assignment) throw new AppError(404, 'Assignment not found');
  if (req.user.role === 'teacher') {
    await assertBatchSubjectAccess(req.user, assignment.batchId, assignment.subjectId);
    if (String(assignment.createdBy) !== String(req.user._id)) throw new AppError(403, 'You can only manage assignments you created');
  }
  const shouldNotify = input.status === 'published' && assignment.status !== 'published';
  assignment.status = input.status;
  if (shouldNotify) assignment.notificationVersion += 1;
  await assignment.save();
  await audit(req, 'assignment.updated', 'Assignment', assignment._id, { status: input.status });
  if (shouldNotify) {
    await notifyActiveStudentsInBatch(assignment.batchId, {
      eventKey: `assignment:${assignment._id}:${assignment.notificationVersion}`,
      category: 'academic',
      title: 'New assignment posted',
      body: `${assignment.title} is due ${assignment.dueAt.toISOString().slice(0, 10)}.`,
      data: { route: '/student/assignments', assignmentId: String(assignment._id) },
      templateKey: 'academic_update',
    });
  }
  return sendData(res, assignment);
}));

router.get('/assignments/:assignmentId/attachments/:index', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.assignmentId);
  const assignment = await Assignment.findById(req.params.assignmentId);
  if (!assignment) throw new AppError(404, 'Assignment not found');
  if (req.user.role === 'student' && assignment.status === 'draft') throw new AppError(404, 'Assignment not found');
  await assertBatchSubjectAccess(req.user, assignment.batchId, assignment.subjectId);
  return sendFile(res, assertFileIndex(assignment.attachments, req.params.index));
}));

router.get('/assignments/:assignmentId/submissions', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.assignmentId);
  const assignment = await Assignment.findById(req.params.assignmentId);
  if (!assignment) throw new AppError(404, 'Assignment not found');
  if (req.user.role === 'student') {
    await assertStudentEnrollment(req.user._id, assignment.batchId);
    const submission = await AssignmentSubmission.findOne({ assignmentId: assignment._id, studentId: req.user._id }).populate('reviewedBy', 'name');
    return sendData(res, submission ? [submission] : []);
  }
  await assertBatchSubjectAccess(req.user, assignment.batchId, assignment.subjectId);
  const submissions = await AssignmentSubmission.find({ assignmentId: assignment._id })
    .populate('studentId', 'name loginId').populate('reviewedBy', 'name').sort({ submittedAt: -1 }).limit(500);
  return sendData(res, submissions);
}));

router.post('/assignments/:assignmentId/submissions', allowRoles('student'), receiveFiles.array('attachments', 5), asyncHandler(async (req, res) => {
  assertObjectId(req.params.assignmentId);
  const input = z.object({ response: z.string().trim().max(10000).optional() }).strict().parse(req.body);
  const assignment = await Assignment.findOne({ _id: req.params.assignmentId, status: 'published' });
  if (!assignment) throw new AppError(404, 'Published assignment not found');
  await assertStudentEnrollment(req.user._id, assignment.batchId);
  if (new Date() > assignment.dueAt) throw new AppError(409, 'The assignment deadline has passed');
  if (!input.response && !(req.files || []).length) throw new AppError(400, 'Provide a written response or attach a file');
  if (await AssignmentSubmission.exists({ assignmentId: assignment._id, studentId: req.user._id })) {
    throw new AppError(409, 'A submission already exists for this assignment');
  }
  const stored = await storeUploads(req.files || []);
  let submission;
  try {
    submission = await AssignmentSubmission.create({
      assignmentId: assignment._id, studentId: req.user._id, response: input.response || '', attachments: stored,
    });
  } catch (error) {
    await removeStoredFiles(stored);
    throw error;
  }
  await audit(req, 'assignment.submitted', 'AssignmentSubmission', submission._id, { assignmentId: assignment._id });
  return sendData(res, submission, 201);
}));

router.patch('/assignments/:assignmentId/submissions/:submissionId', allowRoles('owner', 'teacher'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.assignmentId);
  assertObjectId(req.params.submissionId);
  const input = z.object({ score: z.number().int().min(0), feedback: z.string().trim().max(3000).optional() }).strict().parse(req.body);
  const [assignment, submission] = await Promise.all([
    Assignment.findById(req.params.assignmentId),
    AssignmentSubmission.findOne({ _id: req.params.submissionId, assignmentId: req.params.assignmentId }),
  ]);
  if (!assignment || !submission) throw new AppError(404, 'Assignment or submission not found');
  if (input.score > assignment.maxScore) throw new AppError(400, 'Score cannot exceed the assignment maximum');
  if (req.user.role === 'teacher') await assertBatchSubjectAccess(req.user, assignment.batchId, assignment.subjectId);
  submission.score = input.score;
  submission.feedback = input.feedback || '';
  submission.reviewedBy = req.user._id;
  submission.reviewedAt = new Date();
  await submission.save();
  await audit(req, 'assignment.graded', 'AssignmentSubmission', submission._id, { score: input.score });
  return sendData(res, submission);
}));

router.get('/assignments/:assignmentId/submissions/:submissionId/attachments/:index', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.assignmentId);
  assertObjectId(req.params.submissionId);
  const [assignment, submission] = await Promise.all([
    Assignment.findById(req.params.assignmentId),
    AssignmentSubmission.findOne({ _id: req.params.submissionId, assignmentId: req.params.assignmentId }),
  ]);
  if (!assignment || !submission) throw new AppError(404, 'Assignment or submission not found');
  if (req.user.role === 'student') {
    if (String(submission.studentId) !== String(req.user._id)) throw new AppError(403, 'You can only view your own submission files');
  } else {
    await assertBatchSubjectAccess(req.user, assignment.batchId, assignment.subjectId);
  }
  return sendFile(res, assertFileIndex(submission.attachments, req.params.index));
}));

export default router;
