import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  eventKey: { type: String, required: true, maxlength: 220 },
  category: { type: String, enum: ['admission', 'fees', 'academic', 'announcement', 'system'], required: true },
  channel: { type: String, enum: ['in_app', 'push', 'sms', 'whatsapp'], required: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  readAt: { type: Date, default: null },
  deliveryStatus: { type: String, enum: ['sent', 'pending', 'processing', 'retry', 'failed', 'skipped'], default: 'sent' },
  attemptCount: { type: Number, min: 0, default: 0 },
  nextAttemptAt: { type: Date, default: null },
  sentAt: { type: Date, default: null },
  providerMessageId: { type: String, trim: true, maxlength: 160, default: '' },
  lastErrorCode: { type: String, trim: true, maxlength: 80, default: '' },
  templateKey: { type: String, trim: true, maxlength: 80, default: '' },
}, { timestamps: true });

notificationSchema.index({ recipientId: 1, eventKey: 1, channel: 1 }, { unique: true });
notificationSchema.index({ recipientId: 1, channel: 1, createdAt: -1 });
notificationSchema.index({ deliveryStatus: 1, nextAttemptAt: 1, createdAt: 1 });

export default mongoose.model('Notification', notificationSchema);
