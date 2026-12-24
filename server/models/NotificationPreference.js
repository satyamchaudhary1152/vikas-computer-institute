import mongoose from 'mongoose';

const notificationPreferenceSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  inApp: { type: Boolean, default: true },
  push: { type: Boolean, default: false },
  sms: { type: Boolean, default: false },
  smsOptIn: { type: Boolean, default: false },
  whatsapp: { type: Boolean, default: false },
  whatsappOptIn: { type: Boolean, default: false },
  mutedCategories: {
    type: [{ type: String, enum: ['admission', 'fees', 'academic', 'announcement', 'system'] }],
    default: [],
  },
}, { timestamps: true });

export default mongoose.model('NotificationPreference', notificationPreferenceSchema);
