import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, requirePasswordChanged, allowRoles } from '../middleware/requireAuth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/responses.js';
import { audit } from '../services/audit.js';
import { assertBatchSubjectAccess, assertObjectId, assertStudentEnrollment, visibleBatchIds } from '../services/phase2Access.js';
import McqTest from '../models/McqTest.js';
import TestAttempt from '../models/TestAttempt.js';
import { notifyActiveStudentsInBatch } from '../services/notificationEvents.js';

const router = Router();
router.use(requireAuth, requirePasswordChanged);

function publicTest(test) {
  const data = test.toObject ? test.toObject() : test;
  return {
    ...data,
    questions: data.questions.map(({ correctOptionIndex, ...question }) => question),
  };
}

function publicAttempt(attempt, test, revealResult = false) {
  return {
    id: attempt.id || String(attempt._id),
    testId: attempt.testId,
    attemptNumber: attempt.attemptNumber,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    status: attempt.status,
    answers: attempt.answers,
    ...(revealResult ? { score: attempt.score, correctCount: attempt.correctCount, incorrectCount: attempt.incorrectCount } : {}),
    test: test ? publicTest(test) : undefined,
  };
}

async function finalizeAttempt(attempt, test, timedOut = false) {
  const answers = new Map(attempt.answers.map((answer) => [answer.questionIndex, answer.selectedOptionIndex]));
  let score = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  for (const [index, question] of test.questions.entries()) {
    if (!answers.has(index)) continue;
    if (answers.get(index) === question.correctOptionIndex) {
      score += question.marks;
      correctCount += 1;
    } else {
      score -= question.negativeMarks;
      incorrectCount += 1;
    }
  }
  const updated = await TestAttempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress' },
    { $set: { status: timedOut ? 'timed_out' : 'submitted', submittedAt: new Date(), score: Math.max(0, score), correctCount, incorrectCount } },
    { returnDocument: 'after', runValidators: true },
  );
  return updated || TestAttempt.findById(attempt._id);
}

async function assertStudentTestAccess(userId, test) {
  await assertStudentEnrollment(userId, test.batchId);
}

const questionSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  options: z.array(z.string().trim().min(1).max(500)).min(2).max(6),
  correctOptionIndex: z.number().int().min(0).max(5),
  marks: z.number().int().min(1).max(1000),
  negativeMarks: z.number().min(0).max(1000),
}).strict().refine((question) => question.correctOptionIndex < question.options.length, 'Correct answer must reference an available option');

router.get('/tests', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  const batches = await visibleBatchIds(req.user);
  const filter = {};
  if (batches) filter.batchId = { $in: batches };
  if (req.user.role === 'student') filter.status = 'published';
  if (req.query.batchId) {
    assertObjectId(req.query.batchId);
    if (batches && !batches.some((id) => String(id) === req.query.batchId)) throw new AppError(403, 'Batch is outside your access scope');
    filter.batchId = req.query.batchId;
  }
  const tests = await McqTest.find(filter).populate('batchId', 'name').populate('subjectId', 'name').sort({ startsAt: 1 }).limit(500);
  return sendData(res, tests.map(publicTest));
}));

router.post('/tests', allowRoles('teacher'), asyncHandler(async (req, res) => {
  const input = z.object({
    batchId: z.string().refine(mongoose.isValidObjectId),
    subjectId: z.string().refine(mongoose.isValidObjectId),
    title: z.string().trim().min(2).max(160),
    instructions: z.string().trim().max(3000).optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date(),
    durationSeconds: z.number().int().min(60).max(86400),
    maxAttempts: z.number().int().min(1).max(5).default(1),
    resultsVisible: z.boolean().default(true),
    status: z.enum(['draft', 'published']).default('draft'),
    questions: z.array(questionSchema).min(1).max(100),
  }).strict().parse(req.body);
  await assertBatchSubjectAccess(req.user, input.batchId, input.subjectId);
  if (input.endsAt <= input.startsAt) throw new AppError(400, 'Test end time must follow its start time');
  const test = await McqTest.create({
    ...input,
    notificationVersion: input.status === 'published' ? 1 : 0,
    questions: input.questions.map((question) => ({
      ...question,
      options: question.options.map((text) => ({ text })),
    })),
    createdBy: req.user._id,
  });
  await audit(req, 'mcq-test.created', 'McqTest', test._id, { batchId: input.batchId, subjectId: input.subjectId });
  if (test.status === 'published') {
    await notifyActiveStudentsInBatch(test.batchId, {
      eventKey: `mcq-test:${test._id}:${test.notificationVersion}`,
      category: 'academic',
      title: 'New test scheduled',
      body: `${test.title} is available from ${test.startsAt.toISOString()}.`,
      data: { route: '/student/tests', testId: String(test._id) },
      templateKey: 'academic_update',
    });
  }
  return sendData(res, publicTest(test), 201);
}));

router.patch('/tests/:testId', allowRoles('owner', 'teacher'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.testId);
  const input = z.object({
    status: z.enum(['draft', 'published', 'closed']).optional(),
    resultsVisible: z.boolean().optional(),
  }).strict().refine((data) => Object.keys(data).length > 0).parse(req.body);
  const test = await McqTest.findById(req.params.testId);
  if (!test) throw new AppError(404, 'Test not found');
  if (req.user.role === 'teacher') {
    await assertBatchSubjectAccess(req.user, test.batchId, test.subjectId);
    if (String(test.createdBy) !== String(req.user._id)) throw new AppError(403, 'You can only manage tests you created');
  }
  const shouldNotify = input.status === 'published' && test.status !== 'published';
  Object.assign(test, input);
  if (shouldNotify) test.notificationVersion += 1;
  await test.save();
  await audit(req, 'mcq-test.updated', 'McqTest', test._id, input);
  if (shouldNotify) {
    await notifyActiveStudentsInBatch(test.batchId, {
      eventKey: `mcq-test:${test._id}:${test.notificationVersion}`,
      category: 'academic',
      title: 'New test scheduled',
      body: `${test.title} is available from ${test.startsAt.toISOString()}.`,
      data: { route: '/student/tests', testId: String(test._id) },
      templateKey: 'academic_update',
    });
  }
  return sendData(res, publicTest(test));
}));

router.post('/tests/:testId/attempts', allowRoles('student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.testId);
  const test = await McqTest.findById(req.params.testId);
  if (!test) throw new AppError(404, 'Test not found');
  await assertStudentTestAccess(req.user._id, test);
  if (test.status !== 'published') throw new AppError(404, 'Published test not found');
  const now = new Date();
  if (now < test.startsAt || now > test.endsAt) throw new AppError(409, 'Test is not currently available');
  let existing = await TestAttempt.findOne({ testId: test._id, studentId: req.user._id, status: 'in_progress' });
  if (existing) {
    if (existing.expiresAt <= now) existing = await finalizeAttempt(existing, test, true);
    else return sendData(res, publicAttempt(existing, test));
  }
  const attemptCount = await TestAttempt.countDocuments({ testId: test._id, studentId: req.user._id });
  if (attemptCount >= test.maxAttempts) throw new AppError(409, 'No attempts remain for this test');
  const startedAt = now;
  const expiresAt = new Date(Math.min(now.getTime() + test.durationSeconds * 1000, test.endsAt.getTime()));
  const attempt = await TestAttempt.create({
    testId: test._id, studentId: req.user._id, attemptNumber: attemptCount + 1, startedAt, expiresAt,
  });
  await audit(req, 'mcq-test.started', 'TestAttempt', attempt._id, { testId: test._id, attemptNumber: attempt.attemptNumber });
  return sendData(res, publicAttempt(attempt, test), 201);
}));

router.get('/tests/:testId/attempts/:attemptId', allowRoles('student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.testId);
  assertObjectId(req.params.attemptId);
  const [test, attempt] = await Promise.all([
    McqTest.findById(req.params.testId),
    TestAttempt.findOne({ _id: req.params.attemptId, testId: req.params.testId, studentId: req.user._id }),
  ]);
  if (!test || !attempt) throw new AppError(404, 'Test attempt not found');
  await assertStudentTestAccess(req.user._id, test);
  const current = attempt.status === 'in_progress' && attempt.expiresAt <= new Date()
    ? await finalizeAttempt(attempt, test, true) : attempt;
  const reveal = current.status !== 'in_progress' && test.resultsVisible;
  return sendData(res, publicAttempt(current, test, reveal));
}));

router.put('/tests/:testId/attempts/:attemptId/answers', allowRoles('student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.testId);
  assertObjectId(req.params.attemptId);
  const input = z.object({
    answers: z.array(z.object({ questionIndex: z.number().int().min(0), selectedOptionIndex: z.number().int().min(0) }).strict()).max(100),
  }).strict().parse(req.body);
  if (new Set(input.answers.map((answer) => answer.questionIndex)).size !== input.answers.length) throw new AppError(400, 'Each question may have only one selected answer');
  const [test, attempt] = await Promise.all([
    McqTest.findById(req.params.testId),
    TestAttempt.findOne({ _id: req.params.attemptId, testId: req.params.testId, studentId: req.user._id }),
  ]);
  if (!test || !attempt) throw new AppError(404, 'Test attempt not found');
  await assertStudentTestAccess(req.user._id, test);
  for (const answer of input.answers) {
    const question = test.questions[answer.questionIndex];
    if (!question || answer.selectedOptionIndex >= question.options.length) throw new AppError(400, 'Answer references an unavailable option');
  }
  const now = new Date();
  if (attempt.status !== 'in_progress') throw new AppError(409, 'Test attempt is already submitted');
  if (attempt.expiresAt <= now) {
    const finalized = await finalizeAttempt(attempt, test, true);
    return sendData(res, publicAttempt(finalized, test, test.resultsVisible));
  }
  const updated = await TestAttempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress', expiresAt: { $gt: now } },
    { $set: { answers: input.answers } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw new AppError(409, 'Test attempt has expired or was submitted');
  return sendData(res, publicAttempt(updated, test));
}));

router.post('/tests/:testId/attempts/:attemptId/submit', allowRoles('student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.testId);
  assertObjectId(req.params.attemptId);
  const [test, attempt] = await Promise.all([
    McqTest.findById(req.params.testId),
    TestAttempt.findOne({ _id: req.params.attemptId, testId: req.params.testId, studentId: req.user._id }),
  ]);
  if (!test || !attempt) throw new AppError(404, 'Test attempt not found');
  await assertStudentTestAccess(req.user._id, test);
  if (attempt.status !== 'in_progress') throw new AppError(409, 'Test attempt is already submitted');
  const timedOut = attempt.expiresAt <= new Date();
  const submitted = await finalizeAttempt(attempt, test, timedOut);
  await audit(req, timedOut ? 'mcq-test.timed-out' : 'mcq-test.submitted', 'TestAttempt', submitted._id, { testId: test._id, score: submitted.score });
  return sendData(res, publicAttempt(submitted, test, test.resultsVisible));
}));

router.get('/tests/:testId/results', allowRoles('owner', 'teacher', 'student'), asyncHandler(async (req, res) => {
  assertObjectId(req.params.testId);
  const test = await McqTest.findById(req.params.testId);
  if (!test) throw new AppError(404, 'Test not found');
  if (req.user.role === 'student') {
    await assertStudentTestAccess(req.user._id, test);
    if (!test.resultsVisible) throw new AppError(403, 'Test results are not available yet');
    const attempts = await TestAttempt.find({ testId: test._id, studentId: req.user._id }).sort({ attemptNumber: 1 });
    return sendData(res, attempts.filter((item) => item.status !== 'in_progress').map((item) => publicAttempt(item, null, true)));
  }
  await assertBatchSubjectAccess(req.user, test.batchId, test.subjectId);
  const attempts = await TestAttempt.find({ testId: test._id }).populate('studentId', 'name loginId').sort({ submittedAt: -1 }).limit(1000);
  return sendData(res, attempts.filter((item) => item.status !== 'in_progress').map((item) => ({
    ...publicAttempt(item, null, true), student: item.studentId,
  })));
}));

export default router;
