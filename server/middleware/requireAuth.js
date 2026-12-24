import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Session from '../models/Session.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new AppError(401, 'Authentication required');

  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
  } catch {
    throw new AppError(401, 'Access token is invalid or expired');
  }

  if (!claims.sid) throw new AppError(401, 'Access token has no active session');
  const [user, session] = await Promise.all([
    User.findById(claims.sub).select('_id name loginId role isActive mustChangePassword'),
    Session.exists({ _id: claims.sid, userId: claims.sub, revokedAt: null, expiresAt: { $gt: new Date() } }),
  ]);
  if (!user || !user.isActive || !session) throw new AppError(401, 'Account or session is unavailable');
  req.user = user;
  next();
});

export function allowRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action'));
    }
    return next();
  };
}

export function requirePasswordChanged(req, _res, next) {
  if (req.user?.mustChangePassword) {
    return next(new AppError(403, 'You must change your password before continuing'));
  }
  return next();
}
