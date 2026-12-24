import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { z } from 'zod';
import User from '../models/User.js';
import Session from '../models/Session.js';
import PasswordReset from '../models/PasswordReset.js';
import { cloudinaryConfigured } from '../config/cloudinary.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createOpaqueToken, hashToken, refreshExpiry, signAccessToken, signRefreshToken } from '../utils/tokens.js';
import { sendData } from '../utils/responses.js';

const passwordSchema = z.string().min(12).max(72).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password cannot exceed 72 UTF-8 bytes');
const cookieName = 'vci_refresh';
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  sameSite: process.env.COOKIE_SAME_SITE || 'lax',
  path: '/api/auth',
  maxAge: Number(process.env.REFRESH_TOKEN_DAYS || 14) * 24 * 60 * 60 * 1000,
});

function clearRefreshCookie(res) {
  const options = cookieOptions();
  delete options.maxAge;
  res.clearCookie(cookieName, options);
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    loginId: user.loginId,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
  };
}

export const login = asyncHandler(async (req, res) => {
  const input = z.object({
    loginId: z.string().trim().min(1).max(80),
    password: z.string().min(1).max(72).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password cannot exceed 72 UTF-8 bytes'),
  }).parse(req.body);
  const user = await User.findOne({ loginId: input.loginId.toLowerCase() }).select('+password');
  if (!user || !user.isActive || !(await bcrypt.compare(input.password, user.password))) {
    throw new AppError(401, 'Login ID or password is incorrect');
  }

  const sessionId = new mongoose.Types.ObjectId();
  const refreshToken = signRefreshToken(user.id, sessionId.toString());
  await Session.create({
    _id: sessionId,
    userId: user._id,
    refreshTokenHash: hashToken(refreshToken),
    deviceInfo: String(req.get('user-agent') || '').slice(0, 300),
    expiresAt: refreshExpiry(),
  });
  user.lastLogin = new Date();
  await user.save();
  res.cookie(cookieName, refreshToken, cookieOptions());
  return sendData(res, { user: publicUser(user), accessToken: signAccessToken(user, sessionId.toString()) });
});

export const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies[cookieName];
  if (!token) throw new AppError(401, 'Refresh session is missing');
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
  } catch {
    clearRefreshCookie(res);
    throw new AppError(401, 'Refresh session is invalid or expired');
  }
  if (claims.typ !== 'refresh' || !claims.sid) throw new AppError(401, 'Refresh session is invalid');

  const session = await Session.findOne({ _id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { $gt: new Date() } }).select('+refreshTokenHash');
  if (!session || session.refreshTokenHash !== hashToken(token)) {
    if (session) {
      session.revokedAt = new Date();
      await session.save();
    }
    clearRefreshCookie(res);
    throw new AppError(401, 'Refresh session is no longer valid');
  }
  const user = await User.findById(claims.sub);
  if (!user || !user.isActive) {
    session.revokedAt = new Date();
    await session.save();
    clearRefreshCookie(res);
    throw new AppError(401, 'Account is unavailable');
  }

  const nextToken = signRefreshToken(user.id, session.id);
  const updated = await Session.findOneAndUpdate(
    { _id: session._id, refreshTokenHash: hashToken(token), revokedAt: null },
    { $set: { refreshTokenHash: hashToken(nextToken), expiresAt: refreshExpiry(), lastActiveAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!updated) throw new AppError(401, 'Refresh session has already been rotated');
  res.cookie(cookieName, nextToken, cookieOptions());
  return sendData(res, { user: publicUser(user), accessToken: signAccessToken(user, session.id) });
});

export const logout = asyncHandler(async (req, res) => {
  const credentials = [
    { token: req.cookies[cookieName], secret: process.env.JWT_REFRESH_SECRET },
    { token: (req.get('authorization') || '').replace(/^Bearer\s+/i, ''), secret: process.env.JWT_ACCESS_SECRET },
  ];
  for (const credential of credentials) {
    if (!credential.token) continue;
    try {
      const claims = jwt.verify(credential.token, credential.secret);
      if (claims.sid) {
        await Session.updateOne({ _id: claims.sid, userId: claims.sub, revokedAt: null }, { $set: { revokedAt: new Date() } });
      }
    } catch (error) {
      if (error.name !== 'JsonWebTokenError' && error.name !== 'TokenExpiredError') throw error;
    }
  }
  clearRefreshCookie(res);
  return sendData(res, { message: 'Signed out' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const input = z.object({ loginId: z.string().trim().min(1).max(80) }).parse(req.body);
  if (process.env.NODE_ENV === 'production' && !process.env.PASSWORD_RESET_DELIVERY_URL) {
    throw new AppError(503, 'Password-reset delivery has not been configured');
  }
  if (process.env.NODE_ENV === 'production') {
    let deliveryUrl;
    try {
      deliveryUrl = new URL(process.env.PASSWORD_RESET_DELIVERY_URL);
    } catch {
      throw new AppError(503, 'Password-reset delivery URL is invalid');
    }
    if (deliveryUrl.protocol !== 'https:') throw new AppError(503, 'Password-reset delivery must use HTTPS');
  }
  const user = await User.findOne({ loginId: input.loginId.toLowerCase(), isActive: true });
  let developmentResetToken;
  if (user && process.env.NODE_ENV !== 'production') {
    const rawToken = createOpaqueToken();
    await PasswordReset.create({
      userId: user._id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
    developmentResetToken = rawToken;
  } else if (user && process.env.PASSWORD_RESET_DELIVERY_URL) {
    const rawToken = createOpaqueToken();
    await PasswordReset.create({
      userId: user._id,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
    const response = await fetch(process.env.PASSWORD_RESET_DELIVERY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.PASSWORD_RESET_DELIVERY_TOKEN || ''}` },
      body: JSON.stringify({ loginId: user.loginId, token: rawToken, expiresInMinutes: 15 }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new AppError(502, 'Password reset delivery failed');
  }
  return sendData(res, {
    message: 'If the account is eligible, password-reset instructions will be sent.',
    ...(developmentResetToken ? { developmentResetToken } : {}),
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const input = z.object({ token: z.string().min(32).max(200), password: passwordSchema }).parse(req.body);
  const reset = await PasswordReset.findOne({
    tokenHash: hashToken(input.token),
    usedAt: null,
    expiresAt: { $gt: new Date() },
  }).select('+tokenHash');
  if (!reset) throw new AppError(400, 'Password reset token is invalid or expired');
  const hashed = await bcrypt.hash(input.password, 12);
  const consumed = await PasswordReset.findOneAndUpdate(
    { _id: reset._id, usedAt: null },
    { $set: { usedAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!consumed) throw new AppError(400, 'Password reset token has already been used');
  await User.updateOne({ _id: reset.userId }, { $set: { password: hashed, mustChangePassword: false } });
  await Session.updateMany({ userId: reset.userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return sendData(res, { message: 'Password has been reset. Please sign in again.' });
});

export const changePassword = asyncHandler(async (req, res) => {
  const input = z.object({ currentPassword: z.string().min(1).max(128), password: passwordSchema }).parse(req.body);
  const user = await User.findById(req.user.id).select('+password');
  if (!(await bcrypt.compare(input.currentPassword, user.password))) throw new AppError(401, 'Current password is incorrect');
  user.password = await bcrypt.hash(input.password, 12);
  user.mustChangePassword = false;
  await user.save();
  await Session.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  clearRefreshCookie(res);
  return sendData(res, { message: 'Password updated. Sign in again.' });
});

export const currentUser = asyncHandler(async (req, res) => sendData(res, { user: publicUser(req.user) }));
