import mongoose from 'mongoose';

const batchSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  courseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  daysOfWeek: { type: [{ type: String, enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] }], required: true, default: ['mon', 'tue', 'wed', 'thu', 'fri'] },
  capacity: { type: Number, required: true, min: 1, max: 1000 },
  status: { type: String, enum: ['upcoming', 'active', 'completed', 'inactive'], default: 'upcoming', index: true },
}, { timestamps: true });

batchSchema.index({ name: 1, courseId: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
export default mongoose.model('Batch', batchSchema);
