import mongoose from 'mongoose';

const studentProfileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  phone: { type: String, trim: true, maxlength: 24 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  address: { type: String, trim: true, maxlength: 500 },
  dateOfBirth: Date,
  gender: { type: String, enum: ['female', 'male', 'non_binary', 'prefer_not_to_say'] },
  admissionDate: { type: Date, default: Date.now },
  profileImage: { type: String, trim: true },
}, { timestamps: true });

export default mongoose.model('StudentProfile', studentProfileSchema);
