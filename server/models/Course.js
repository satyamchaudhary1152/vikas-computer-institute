import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  duration: { type: Number, required: true, min: 1 },
  durationUnit: { type: String, required: true, enum: ['days', 'weeks', 'months', 'years'] },
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

courseSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export default mongoose.model('Course', courseSchema);
