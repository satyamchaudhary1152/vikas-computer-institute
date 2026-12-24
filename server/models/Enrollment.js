import mongoose from 'mongoose';

const enrollmentSchema = new mongoose.Schema({
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  admissionDate: { type: Date, required: true, default: Date.now },
  courseStartDate: { type: Date, required: true },
  expectedCompletionDate: { type: Date, required: true },
  status: { type: String, enum: ['active', 'completed', 'withdrawn'], default: 'active', index: true },
}, { timestamps: true });

enrollmentSchema.index({ studentId: 1, courseId: 1, batchId: 1 }, { unique: true });
export default mongoose.model('Enrollment', enrollmentSchema);
