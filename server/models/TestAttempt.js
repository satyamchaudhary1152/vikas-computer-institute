import mongoose from 'mongoose';

const answerSchema = new mongoose.Schema({
  questionIndex: { type: Number, required: true, min: 0 },
  selectedOptionIndex: { type: Number, required: true, min: 0 },
}, { _id: false });

const testAttemptSchema = new mongoose.Schema({
  testId: { type: mongoose.Schema.Types.ObjectId, ref: 'McqTest', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  attemptNumber: { type: Number, required: true, min: 1 },
  startedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  submittedAt: { type: Date },
  status: { type: String, enum: ['in_progress', 'submitted', 'timed_out'], default: 'in_progress' },
  answers: { type: [answerSchema], default: [] },
  score: { type: Number, min: 0 },
  correctCount: { type: Number, min: 0 },
  incorrectCount: { type: Number, min: 0 },
}, { timestamps: true });

testAttemptSchema.index({ testId: 1, studentId: 1, attemptNumber: 1 }, { unique: true });
testAttemptSchema.index({ studentId: 1, createdAt: -1 });
export default mongoose.model('TestAttempt', testAttemptSchema);
