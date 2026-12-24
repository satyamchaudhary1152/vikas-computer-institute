import mongoose from 'mongoose';

const fileSchema = new mongoose.Schema({
  storageKey: { type: String, required: true },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], required: true },
  size: { type: Number, required: true, min: 1 },
}, { _id: false });

const assignmentSubmissionSchema = new mongoose.Schema({
  assignmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Assignment', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  response: { type: String, trim: true, maxlength: 10000, default: '' },
  attachments: { type: [fileSchema], default: [] },
  submittedAt: { type: Date, required: true, default: Date.now },
  score: { type: Number, min: 0 },
  feedback: { type: String, trim: true, maxlength: 3000, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date },
}, { timestamps: true });

assignmentSubmissionSchema.index({ assignmentId: 1, studentId: 1 }, { unique: true });
assignmentSubmissionSchema.index({ studentId: 1, submittedAt: -1 });
export default mongoose.model('AssignmentSubmission', assignmentSubmissionSchema);
