import mongoose from 'mongoose';

const announcementSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  body: { type: String, required: true, trim: true, maxlength: 3000 },
  isPublished: { type: Boolean, default: false, index: true },
  targetRoles: { type: [{ type: String, enum: ['owner', 'admin', 'teacher', 'student'] }], default: ['teacher', 'student'] },
  batchIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }], default: [] },
  notificationVersion: { type: Number, min: 0, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export default mongoose.model('Announcement', announcementSchema);
