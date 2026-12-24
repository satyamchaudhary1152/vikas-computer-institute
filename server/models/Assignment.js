import mongoose from 'mongoose';

const fileSchema = new mongoose.Schema({
  storageKey: { type: String, required: true },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], required: true },
  size: { type: Number, required: true, min: 1 },
}, { _id: false });

const assignmentSchema = new mongoose.Schema({
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  instructions: { type: String, required: true, trim: true, maxlength: 5000 },
  dueAt: { type: Date, required: true },
  maxScore: { type: Number, required: true, min: 1, max: 10000, validate: Number.isSafeInteger },
  status: { type: String, enum: ['draft', 'published', 'closed'], default: 'published', index: true },
  notificationVersion: { type: Number, min: 0, default: 0 },
  attachments: { type: [fileSchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

assignmentSchema.index({ batchId: 1, status: 1, dueAt: 1 });
export default mongoose.model('Assignment', assignmentSchema);
