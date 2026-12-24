import mongoose from 'mongoose';

const instituteSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, immutable: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export default mongoose.model('InstituteSetting', instituteSettingSchema);
