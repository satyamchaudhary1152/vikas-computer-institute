import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  refreshTokenHash: { type: String, required: true, select: false },
  deviceInfo: { type: String, maxlength: 300, default: '' },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  lastActiveAt: { type: Date, default: Date.now },
  revokedAt: { type: Date, default: null },
}, { timestamps: true });

export default mongoose.model('Session', sessionSchema);
