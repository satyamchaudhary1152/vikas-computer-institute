import Notification from '../models/Notification.js';
import NotificationPreference from '../models/NotificationPreference.js';
import PushDevice from '../models/PushDevice.js';
import StudentProfile from '../models/StudentProfile.js';
import TeacherProfile from '../models/TeacherProfile.js';
import Enrollment from '../models/Enrollment.js';
import User from '../models/User.js';
import { publishNotification } from './notificationStream.js';

async function insertNotification(notification) {
  try {
    const result = await Notification.updateOne(
      { recipientId: notification.recipientId, eventKey: notification.eventKey, channel: notification.channel },
      { $setOnInsert: notification },
      { upsert: true },
    );
    if (!result.upsertedCount) return false;
    if (notification.channel === 'in_app') {
      const created = await Notification.findById(result.upsertedId);
      if (created) publishNotification(notification.recipientId, created);
    }
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}

export async function enqueueNotificationEvent({
  eventKey, category, title, body, data = {}, recipients, templateKey = '',
}) {
  const recipientIds = [...new Set(recipients.map((user) => String(user._id)))];
  if (!recipientIds.length) return { created: 0 };
  const [preferences, pushUserIds, studentProfiles, teacherProfiles] = await Promise.all([
    NotificationPreference.find({ userId: { $in: recipientIds } }).lean(),
    PushDevice.distinct('userId', { userId: { $in: recipientIds }, disabledAt: null }),
    StudentProfile.find({ userId: { $in: recipientIds } }).select('userId phone').lean(),
    TeacherProfile.find({ userId: { $in: recipientIds } }).select('userId phone').lean(),
  ]);
  const preferenceByUser = new Map(preferences.map((item) => [String(item.userId), item]));
  const pushUsers = new Set(pushUserIds.map(String));
  const phoneByUser = new Map([...studentProfiles, ...teacherProfiles].map((item) => [String(item.userId), item.phone]));
  let created = 0;
  for (const user of recipients) {
    const userId = String(user._id);
    const preference = preferenceByUser.get(userId) || {};
    if ((preference.mutedCategories || []).includes(category)) continue;
    const common = {
      recipientId: user._id, eventKey, category, title, body, data, templateKey,
    };
    if (preference.inApp !== false) {
      if (await insertNotification({ ...common, channel: 'in_app', deliveryStatus: 'sent', sentAt: new Date() })) created += 1;
    }
    const phone = phoneByUser.get(userId);
    const deliveryChannels = [
      { channel: 'push', enabled: Boolean(preference.push), available: pushUsers.has(userId), missingCode: 'push_device_missing' },
      { channel: 'sms', enabled: Boolean(preference.sms && preference.smsOptIn), available: Boolean(phone), missingCode: 'recipient_phone_missing' },
      { channel: 'whatsapp', enabled: Boolean(preference.whatsapp && preference.whatsappOptIn), available: Boolean(phone), missingCode: 'recipient_phone_missing' },
    ];
    for (const delivery of deliveryChannels) {
      if (!delivery.enabled) continue;
      const canSend = delivery.available;
      if (await insertNotification({
        ...common,
        channel: delivery.channel,
        deliveryStatus: canSend ? 'pending' : 'skipped',
        nextAttemptAt: canSend ? new Date() : null,
        lastErrorCode: canSend ? '' : delivery.missingCode,
      })) created += 1;
    }
  }
  return { created };
}

export async function enqueueNotificationSafely(event) {
  try {
    return await enqueueNotificationEvent(event);
  } catch (error) {
    console.error('Notification event could not be queued', {
      eventKey: event.eventKey,
      errorCode: String(error.code || error.name || 'unknown').slice(0, 40),
    });
    return { created: 0, failed: true };
  }
}

export async function notifyActiveStudentsInBatch(batchId, event) {
  try {
    const studentIds = await Enrollment.distinct('studentId', { batchId, status: 'active' });
    const recipients = await User.find({ _id: { $in: studentIds }, role: 'student', isActive: true });
    return await enqueueNotificationSafely({ ...event, recipients });
  } catch (error) {
    console.error('Notification audience could not be resolved', {
      eventKey: event.eventKey,
      errorCode: String(error.code || error.name || 'unknown').slice(0, 40),
    });
    return { created: 0, failed: true };
  }
}
