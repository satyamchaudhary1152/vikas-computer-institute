import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export function createOpaqueToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(user, sessionId) {
  return jwt.sign(
    { role: user.role, name: user.name, sid: sessionId },
    process.env.JWT_ACCESS_SECRET,
    { subject: user.id, expiresIn: process.env.ACCESS_TOKEN_TTL || '15m' },
  );
}

export function signRefreshToken(userId, sessionId) {
  const days = Number(process.env.REFRESH_TOKEN_DAYS || 14);
  return jwt.sign(
    { sid: sessionId, typ: 'refresh' },
    process.env.JWT_REFRESH_SECRET,
    { subject: userId, expiresIn: `${days}d` },
  );
}

export function refreshExpiry() {
  const days = Number(process.env.REFRESH_TOKEN_DAYS || 14);
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
