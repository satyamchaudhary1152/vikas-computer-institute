import mongoose from 'mongoose';

const optionSchema = new mongoose.Schema({ text: { type: String, required: true, trim: true, maxlength: 500 } });
const questionSchema = new mongoose.Schema({
  prompt: { type: String, required: true, trim: true, maxlength: 2000 },
  options: { type: [optionSchema], validate: { validator: (items) => items.length >= 2 && items.length <= 6 } },
  correctOptionIndex: { type: Number, required: true, min: 0 },
  marks: { type: Number, required: true, min: 1, max: 1000, validate: Number.isSafeInteger },
  negativeMarks: { type: Number, required: true, min: 0, max: 1000 },
});

const mcqTestSchema = new mongoose.Schema({
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  instructions: { type: String, trim: true, maxlength: 3000, default: '' },
  startsAt: { type: Date, required: true },
  endsAt: { type: Date, required: true },
  durationSeconds: { type: Number, required: true, min: 60, max: 86400, validate: Number.isSafeInteger },
  maxAttempts: { type: Number, default: 1, min: 1, max: 5, validate: Number.isSafeInteger },
  resultsVisible: { type: Boolean, default: true },
  status: { type: String, enum: ['draft', 'published', 'closed'], default: 'draft', index: true },
  notificationVersion: { type: Number, min: 0, default: 0 },
  questions: { type: [questionSchema], validate: { validator: (items) => items.length > 0 && items.length <= 100 } },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

mcqTestSchema.pre('validate', function validateTest() {
  if (this.endsAt <= this.startsAt) this.invalidate('endsAt', 'Test end time must follow its start time');
  if (this.questions.some((question) => question.correctOptionIndex >= question.options.length)) {
    this.invalidate('questions', 'Each correct answer must reference an available option');
  }
});

mcqTestSchema.index({ batchId: 1, status: 1, startsAt: 1 });
export default mongoose.model('McqTest', mcqTestSchema);
