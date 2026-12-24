import mongoose from 'mongoose';

const teacherProfileSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  phone: { type: String, trim: true, maxlength: 24 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254 },
  address: { type: String, trim: true, maxlength: 500 },
  qualification: { type: String, trim: true, maxlength: 200 },
  joiningDate: Date,
  profileImage: { type: String, trim: true },
}, { timestamps: true });

export default mongoose.model('TeacherProfile', teacherProfileSchema);
