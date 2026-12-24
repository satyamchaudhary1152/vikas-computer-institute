import { Router } from 'express';
import { changePassword, currentUser, forgotPassword, login, logout, refresh, resetPassword } from '../controllers/authController.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import Session from '../models/Session.js';
import { sendData } from '../utils/responses.js';

const router = Router();

router.post('/login', login);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/change-password', requireAuth, changePassword);
router.get('/me', requireAuth, currentUser);
router.get('/sessions', requireAuth, asyncHandler(async (req, res) => {
  const sessions = await Session.find({ userId: req.user.id, revokedAt: null, expiresAt: { $gt: new Date() } })
    .select('deviceInfo createdAt lastActiveAt expiresAt')
    .sort({ lastActiveAt: -1 });
  return sendData(res, sessions);
}));

export default router;
