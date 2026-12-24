import mongoose from 'mongoose';

const pushDeviceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  deviceKey: { type: String, required: true, trim: true, maxlength: 120 },
  tokenHash: { type: String, default: '', select: false },
  encryptedToken: { type: String, default: '', select: false },
  iv: { type: String, default: '', select: false },
  authTag: { type: String, default: '', select: false },
  platform: { type: String, enum: ['web', 'android'], required: true },
  lastRegisteredAt: { type: Date, default: Date.now },
  disabledAt: { type: Date, default: null, index: true },
}, { timestamps: true });

pushDeviceSchema.index({ userId: 1, platform: 1, deviceKey: 1 }, { unique: true });
pushDeviceSchema.index({ tokenHash: 1 }, { unique: true, partialFilterExpression: { disabledAt: null } });
pushDeviceSchema.index({ userId: 1, disabledAt: 1 });
export default mongoose.model('PushDevice', pushDeviceSchema);
