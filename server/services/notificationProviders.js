import { getApps, initializeApp, cert } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import NotificationPreference from '../models/NotificationPreference.js';
import PushDevice from '../models/PushDevice.js';
import StudentProfile from '../models/StudentProfile.js';
import TeacherProfile from '../models/TeacherProfile.js';
import { decryptPushToken } from './pushTokenCrypto.js';

class ProviderError extends Error {
  constructor(code, retryable = true) {
    super(code);
    this.code = code;
    this.retryable = retryable;
  }
}

let firebaseApp;

function isDeliveryEnabled(env) {
  return env.NODE_ENV === 'production' && env.NOTIFICATION_DELIVERY_ENABLED === 'true';
}

async function recipientContext(notification) {
  const [user, preference] = await Promise.all([
    User.findById(notification.recipientId).select('name role isActive'),
    NotificationPreference.findOne({ userId: notification.recipientId }).lean(),
  ]);
  if (!user?.isActive) return { allowed: false, code: 'recipient_unavailable' };
  const settings = preference || {};
  if ((settings.mutedCategories || []).includes(notification.category)) return { allowed: false, code: 'category_muted' };
  const consent = notification.channel === 'sms'
    ? settings.sms && settings.smsOptIn
    : notification.channel === 'whatsapp'
      ? settings.whatsapp && settings.whatsappOptIn
      : notification.channel === 'push' && settings.push;
  if (!consent) return { allowed: false, code: 'preference_disabled' };
  const profile = user.role === 'student'
    ? await StudentProfile.findOne({ userId: user._id }).select('phone')
    : user.role === 'teacher'
      ? await TeacherProfile.findOne({ userId: user._id }).select('phone')
      : null;
  return { allowed: true, user, phone: profile?.phone || '' };
}

async function firebaseMessaging(env) {
  if (!env.FCM_SERVICE_ACCOUNT_JSON) throw new ProviderError('fcm_not_configured', false);
  if (!firebaseApp) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new ProviderError('fcm_credentials_invalid', false);
    }
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new ProviderError('fcm_credentials_invalid', false);
    }
    firebaseApp = getApps().find((item) => item.name === 'vci-notifications')
      || initializeApp({ credential: cert(serviceAccount) }, 'vci-notifications');
  }
  return getMessaging(firebaseApp);
}

async function deliverPush(notification, context, env) {
  const devices = await PushDevice.find({ userId: notification.recipientId, disabledAt: null })
    .select('+encryptedToken +iv +authTag +tokenHash');
  if (!devices.length) return { status: 'skipped', code: 'push_device_missing' };
  let messaging;
  try {
    messaging = await firebaseMessaging(env);
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('fcm_initialization_failed', false);
  }
  let accepted = 0;
  let temporaryFailures = 0;
  for (const device of devices) {
    let token;
    try {
      token = decryptPushToken(device);
    } catch {
      device.disabledAt = new Date();
      device.tokenHash = '';
      device.encryptedToken = '';
      device.iv = '';
      device.authTag = '';
      await device.save();
      continue;
    }
    try {
      await messaging.send({
        token,
        notification: {
          title: 'Vikas Computer Institute',
          body: 'You have a new institute update. Sign in to view it.',
        },
        data: {
          route: typeof notification.data?.route === 'string'
            && notification.data.route.startsWith('/')
            && !notification.data.route.startsWith('//')
            ? notification.data.route
            : '/login',
        },
      });
      accepted += 1;
    } catch (error) {
      const code = String(error.code || '');
      if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
        device.disabledAt = new Date();
        device.tokenHash = '';
        device.encryptedToken = '';
        device.iv = '';
        device.authTag = '';
        await device.save();
      } else {
        temporaryFailures += 1;
      }
    }
  }
  if (accepted) return { status: 'sent', providerMessageId: `accepted:${accepted}` };
  if (temporaryFailures) throw new ProviderError('fcm_delivery_failed');
  return { status: 'skipped', code: 'push_token_unavailable' };
}

async function deliverSms(notification, context, env) {
  if (!context.phone) return { status: 'skipped', code: 'recipient_phone_missing' };
  if (!env.SMS_GATEWAY_URL || !env.SMS_GATEWAY_TOKEN || !env.SMS_SENDER_ID) {
    return { status: 'skipped', code: 'sms_not_configured' };
  }
  let endpoint;
  try {
    endpoint = new URL(env.SMS_GATEWAY_URL);
  } catch {
    throw new ProviderError('sms_gateway_url_invalid', false);
  }
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search) {
    throw new ProviderError('sms_gateway_url_invalid', false);
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: {
      authorization: `Bearer ${env.SMS_GATEWAY_TOKEN}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ to: context.phone, senderId: env.SMS_SENDER_ID, text: notification.body }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new ProviderError(`sms_gateway_http_${response.status}`, response.status >= 500);
  return { status: 'sent' };
}

const whatsappTemplateEnvironment = {
  admission_confirmation: 'WHATSAPP_TEMPLATE_ADMISSION',
  fee_payment_confirmation: 'WHATSAPP_TEMPLATE_FEE_PAYMENT',
  fee_reminder: 'WHATSAPP_TEMPLATE_FEE_REMINDER',
  announcement: 'WHATSAPP_TEMPLATE_ANNOUNCEMENT',
  academic_update: 'WHATSAPP_TEMPLATE_ANNOUNCEMENT',
};

async function deliverWhatsApp(notification, context, env) {
  if (!context.phone) return { status: 'skipped', code: 'recipient_phone_missing' };
  const templateName = env[whatsappTemplateEnvironment[notification.templateKey]];
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID || '';
  const accessToken = env.WHATSAPP_ACCESS_TOKEN || '';
  const version = env.WHATSAPP_GRAPH_API_VERSION || '';
  if (!templateName || !phoneNumberId || !accessToken || !/^v\d+\.\d+$/.test(version) || !/^\d+$/.test(phoneNumberId)) {
    return { status: 'skipped', code: 'whatsapp_not_configured' };
  }
  const recipient = context.phone.replace(/[^\d+]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(recipient)) return { status: 'skipped', code: 'whatsapp_phone_not_e164' };
  const parameters = Array.isArray(notification.data?.templateParams)
    ? notification.data.templateParams.slice(0, 10).map((text) => ({ type: 'text', text: String(text).slice(0, 1024) }))
    : [];
  const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: 'POST',
    redirect: 'error',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: recipient,
      type: 'template',
      template: {
        name: templateName,
        language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || 'en_US' },
        ...(parameters.length ? { components: [{ type: 'body', parameters }] } : {}),
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new ProviderError(`whatsapp_graph_http_${response.status}`, response.status >= 500);
  let providerMessageId = '';
  try {
    const result = await response.json();
    providerMessageId = String(result.messages?.[0]?.id || '').slice(0, 160);
  } catch {
    providerMessageId = '';
  }
  return { status: 'sent', providerMessageId };
}

export async function deliverExternalNotification(notification, { env = process.env, adapters = {} } = {}) {
  if (env.NODE_ENV === 'test') return { status: 'skipped', code: 'test_mode' };
  if (!isDeliveryEnabled(env)) return { status: 'skipped', code: 'external_delivery_disabled' };
  if (notification.channel === 'push' && !env.FCM_SERVICE_ACCOUNT_JSON) return { status: 'skipped', code: 'fcm_not_configured' };
  const context = await recipientContext(notification);
  if (!context.allowed) return { status: 'skipped', code: context.code };
  if (adapters[notification.channel]) return adapters[notification.channel](notification, context);
  if (notification.channel === 'push') return deliverPush(notification, context, env);
  if (notification.channel === 'sms') return deliverSms(notification, context, env);
  if (notification.channel === 'whatsapp') return deliverWhatsApp(notification, context, env);
  throw new ProviderError('notification_channel_unsupported', false);
}

export async function processNotificationQueue({ limit = 30, env = process.env, adapters = {} } = {}) {
  const now = new Date();
  await Notification.updateMany(
    { channel: { $ne: 'in_app' }, deliveryStatus: 'processing', updatedAt: { $lt: new Date(now.getTime() - 10 * 60 * 1000) } },
    { $set: { deliveryStatus: 'retry', nextAttemptAt: now, lastErrorCode: 'worker_interrupted' } },
  );
  const jobs = await Notification.find({
    channel: { $ne: 'in_app' },
    deliveryStatus: { $in: ['pending', 'retry'] },
    nextAttemptAt: { $lte: now },
  }).sort({ createdAt: 1 }).limit(limit).select('_id').lean();
  let processed = 0;
  for (const job of jobs) {
    const notification = await Notification.findOneAndUpdate(
      { _id: job._id, deliveryStatus: { $in: ['pending', 'retry'] }, nextAttemptAt: { $lte: now } },
      { $set: { deliveryStatus: 'processing' } },
      { returnDocument: 'after' },
    );
    if (!notification) continue;
    try {
      const result = await deliverExternalNotification(notification, { env, adapters });
      notification.deliveryStatus = result.status;
      notification.lastErrorCode = result.code || '';
      notification.providerMessageId = result.providerMessageId || '';
      notification.sentAt = result.status === 'sent' ? new Date() : null;
      notification.nextAttemptAt = null;
      await notification.save();
    } catch (error) {
      const attempts = notification.attemptCount + 1;
      const retryable = error.retryable !== false;
      const exhausted = attempts >= 5;
      notification.attemptCount = attempts;
      notification.deliveryStatus = retryable && !exhausted ? 'retry' : 'failed';
      notification.lastErrorCode = String(error.code || 'provider_error').slice(0, 80);
      notification.nextAttemptAt = notification.deliveryStatus === 'retry'
        ? new Date(Date.now() + Math.min(30 * 60 * 1000, 1000 * (2 ** attempts)))
        : null;
      await notification.save();
      console.error('Notification provider delivery failed', {
        channel: notification.channel,
        notificationId: String(notification._id),
        errorCode: notification.lastErrorCode,
        attempt: attempts,
      });
    }
    processed += 1;
  }
  return { processed };
}
