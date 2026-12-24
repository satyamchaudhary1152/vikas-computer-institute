import { v2 as cloudinary } from 'cloudinary';

const credentials = [
  process.env.CLOUDINARY_CLOUD_NAME,
  process.env.CLOUDINARY_API_KEY,
  process.env.CLOUDINARY_API_SECRET,
];

export const cloudinaryConfigured = credentials.every(Boolean);

if (cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: credentials[0],
    api_key: credentials[1],
    api_secret: credentials[2],
    secure: true,
  });
}

export default cloudinary;
