import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  loginId: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 80 },
  password: { type: String, required: true, select: false },
  role: { type: String, required: true, enum: ['owner', 'admin', 'teacher', 'student'], immutable: true },
  isActive: { type: Boolean, default: true, index: true },
  mustChangePassword: { type: Boolean, default: false },
  lastLogin: { type: Date, default: null },
}, { timestamps: true });

userSchema.set('toJSON', {
  transform(_doc, result) {
    delete result.password;
    delete result.__v;
    return result;
  },
});

userSchema.index({ role: 1 }, { unique: true, partialFilterExpression: { role: 'owner' } });

export default mongoose.model('User', userSchema);
