import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { connectDatabase } from '../config/db.js';

const { OWNER_NAME, OWNER_LOGIN_ID, OWNER_INITIAL_PASSWORD } = process.env;
const secretValues = [process.env.JWT_ACCESS_SECRET, process.env.JWT_REFRESH_SECRET];
if (!OWNER_NAME || !OWNER_LOGIN_ID || !OWNER_INITIAL_PASSWORD) {
  throw new Error('OWNER_NAME, OWNER_LOGIN_ID, and OWNER_INITIAL_PASSWORD must be configured');
}
if (OWNER_INITIAL_PASSWORD.length < 12 || Buffer.byteLength(OWNER_INITIAL_PASSWORD, 'utf8') > 72) {
  throw new Error('OWNER_INITIAL_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes');
}
if (secretValues.some((secret) => !secret || secret.length < 32 || secret.startsWith('replace-'))) {
  throw new Error('Set two distinct, random JWT secrets of at least 32 characters before seeding');
}
if (secretValues[0] === secretValues[1]) throw new Error('JWT access and refresh secrets must be different');

try {
  await connectDatabase();
  await User.init();
  const loginId = OWNER_LOGIN_ID.trim().toLowerCase();
  const existing = await User.findOne({ role: 'owner' });
  if (existing) throw new Error('An owner already exists; refusing to create another');
  if (await User.exists({ loginId })) throw new Error('That login ID is already in use');
  const password = await bcrypt.hash(OWNER_INITIAL_PASSWORD, 12);
  await User.create({ name: OWNER_NAME.trim(), loginId, password, role: 'owner', mustChangePassword: true });
  console.info(`Owner account "${loginId}" initialized. Change its password after first sign-in.`);
} finally {
  await mongoose.disconnect();
}
