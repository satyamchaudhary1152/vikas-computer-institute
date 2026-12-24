import mongoose from 'mongoose';

const fileSchema = new mongoose.Schema({
  storageKey: { type: String, required: true },
  originalName: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], required: true },
  size: { type: Number, required: true, min: 1 },
}, { _id: false });

const studyMaterialSchema = new mongoose.Schema({
  batchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, index: true },
  subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 2000, default: '' },
  file: { type: fileSchema, required: true },
  status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

studyMaterialSchema.index({ batchId: 1, subjectId: 1, status: 1, createdAt: -1 });
export default mongoose.model('StudyMaterial', studyMaterialSchema);
