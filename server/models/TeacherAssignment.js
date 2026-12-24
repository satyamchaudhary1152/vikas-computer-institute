import mongoose from 'mongoose';

const teacherAssignmentSchema = new mongoose.Schema({
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  assignedAt: { type: Date, default: Date.now },
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
}, { timestamps: true });

teacherAssignmentSchema.index({ teacherId: 1, batchId: 1, subjectId: 1 }, { unique: true });
export default mongoose.model('TeacherAssignment', teacherAssignmentSchema);
