import mongoose from 'mongoose';

const websiteContentSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    enum: ['homepageHeadline', 'homepageDescription', 'admissionsNotice', 'aboutIntroduction'],
    unique: true,
  },
  value: { type: String, required: true, trim: true, maxlength: 2000 },
  isPublished: { type: Boolean, default: false },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

export default mongoose.model('WebsiteContent', websiteContentSchema);
