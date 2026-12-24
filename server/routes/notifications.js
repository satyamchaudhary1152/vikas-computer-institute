import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { requireAuth, requirePasswordChanged, allowRoles } from '../middleware/requireAuth.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getPagination, sendData } from '../utils/responses.js';
import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';
import PushDevice from '../models/PushDevice.js';
import { attachNotificationStream } from '../services/notificationStream.js';
import { encryptPushToken, hashPushToken } from '../services/pushTokenCrypto.js';
import { enqueueFeeReminders } from '../services/feeReminderScheduler.js';

const router = Router();
router.use(requireAuth, requirePasswordChanged);

router.get('/', asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = { recipientId: req.user._id, channel: 'in_app' };
  if (req.query.unread === 'true') filter.readAt = null;
  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId: req.user._id, channel: 'in_app', readAt: null }),
  ]);
  return sendData(res, notifications, 200, { page, limit, total, pages: Math.ceil(total / limit), unreadCount });
}));

router.get('/stream', (req, res) => {
  res.status(200).set({
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-store, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  res.flushHeaders();
  res.write(': connected\n\n');
  const detach = attachNotificationStream(req.user._id, res);
  const keepAlive = setInterval(() => {
    if (!res.destroyed && !res.writableEnded) res.write(': keep-alive\n\n');
  }, 25000);
  keepAlive.unref();
  res.on('close', () => {
    clearInterval(keepAlive);
    detach();
  });
});

router.get('/preferences', asyncHandler(async (req, res) => {
  const preferences = await NotificationPreference.findOneAndUpdate(
    { userId: req.user._id },
    { $setOnInsert: { userId: req.user._id } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  return sendData(res, preferences);
}));

router.patch('/preferences', asyncHandler(async (req, res) => {
  const input = z.object({
    inApp: z.boolean().optional(),
    push: z.boolean().optional(),
    sms: z.boolean().optional(),
    smsOptIn: z.boolean().optional(),
    whatsapp: z.boolean().optional(),
    whatsappOptIn: z.boolean().optional(),
    mutedCategories: z.array(z.enum(['admission', 'fees', 'academic', 'announcement', 'system'])).max(5).optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'At least one preference is required').parse(req.body);
  const preferences = await NotificationPreference.findOneAndUpdate(
    { userId: req.user._id },
    { $set: input, $setOnInsert: { userId: req.user._id } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
  return sendData(res, preferences);
}));

router.patch('/:notificationId/read', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.notificationId)) throw new AppError(400, 'Invalid notification ID');
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.notificationId, recipientId: req.user._id, channel: 'in_app' },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' },
  );
  if (!notification) throw new AppError(404, 'Notification not found');
  return sendData(res, notification);
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { recipientId: req.user._id, channel: 'in_app', readAt: null },
    { $set: { readAt: new Date() } },
  );
  return sendData(res, { markedRead: result.modifiedCount });
}));

router.get('/devices', asyncHandler(async (req, res) => {
  const devices = await PushDevice.find({ userId: req.user._id, disabledAt: null })
    .select('platform deviceKey lastRegisteredAt createdAt')
    .sort({ lastRegisteredAt: -1 });
  return sendData(res, devices);
}));

router.post('/devices', asyncHandler(async (req, res) => {
  const input = z.object({
    token: z.string().trim().min(20).max(4096),
    platform: z.enum(['web', 'android']),
    deviceKey: z.string().trim().min(8).max(120),
  }).strict().parse(req.body);
  let encrypted;
  try {
    encrypted = encryptPushToken(input.token);
  } catch {
    throw new AppError(503, 'Push token encryption is not configured');
  }
  try {
    const device = await PushDevice.findOneAndUpdate(
      { userId: req.user._id, platform: input.platform, deviceKey: input.deviceKey },
      {
        $set: {
          ...encrypted,
          tokenHash: hashPushToken(input.token),
          disabledAt: null,
          lastRegisteredAt: new Date(),
        },
        $setOnInsert: { userId: req.user._id, platform: input.platform, deviceKey: input.deviceKey },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).select('platform deviceKey lastRegisteredAt');
    return sendData(res, device, 201);
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'Push token is already registered to another device');
    throw error;
  }
}));

router.delete('/devices/:deviceId', asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.deviceId)) throw new AppError(400, 'Invalid device ID');
  const device = await PushDevice.findOneAndUpdate(
    { _id: req.params.deviceId, userId: req.user._id, disabledAt: null },
    { $set: { disabledAt: new Date(), tokenHash: '', encryptedToken: '', iv: '', authTag: '' } },
    { returnDocument: 'after' },
  ).select('platform deviceKey disabledAt');
  if (!device) throw new AppError(404, 'Push device not found');
  return sendData(res, device);
}));

router.get('/delivery-status', allowRoles('owner'), asyncHandler(async (_req, res) => {
  const deliveries = await Notification.find({ channel: { $ne: 'in_app' } })
    .select('recipientId eventKey category channel deliveryStatus attemptCount sentAt providerMessageId lastErrorCode createdAt')
    .sort({ createdAt: -1 }).limit(100).lean();
  return sendData(res, deliveries);
}));

router.post('/fee-reminders/run', allowRoles('owner'), asyncHandler(async (_req, res) => {
  const result = await enqueueFeeReminders();
  return sendData(res, result, 202);
}));

export default router;
