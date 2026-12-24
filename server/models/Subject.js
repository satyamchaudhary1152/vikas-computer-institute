import mongoose from 'mongoose';

const subjectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  duration: { type: Number, min: 1 },
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
}, { timestamps: true });

subjectSchema.index({ name: 1, courseId: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export default mongoose.model('Subject', subjectSchema);
