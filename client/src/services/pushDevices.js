import { Capacitor } from '@capacitor/core';
import { api } from './api.js';
import { firebaseConfig, firebaseVapidKey } from '../config/firebase.js';

const deviceIdStorageKey = 'vci-push-device-id';
const deviceKeyStorageKey = 'vci-push-device-key';
const pushEnabledStorageKey = 'vci-push-enabled';
const pendingDeviceSaves = new Map();

function getDeviceKey() {
  let key = localStorage.getItem(deviceKeyStorageKey);
  if (!key) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    key = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(deviceKeyStorageKey, key);
  }
  return key;
}

async function saveDevice(token, platform) {
  const pendingKey = `${platform}:${token}`;
  if (pendingDeviceSaves.has(pendingKey)) return pendingDeviceSaves.get(pendingKey);
  const pending = api.post('/notifications/devices', {
    token,
    platform,
    deviceKey: getDeviceKey(),
  }).then(({ data }) => {
    localStorage.setItem(deviceIdStorageKey, data.data._id);
    return data.data._id;
  }).finally(() => pendingDeviceSaves.delete(pendingKey));
  pendingDeviceSaves.set(pendingKey, pending);
  return pending;
}

async function registerAndroidDevice() {
  const { PushNotifications } = await import('@capacitor/push-notifications');
  const permission = await PushNotifications.requestPermissions();
  if (permission.receive !== 'granted') throw new Error('Push notification permission was not granted.');

  await new Promise((resolve, reject) => {
    let registrationListener;
    let errorListener;
    let timer;
    let finished = false;
    const finish = async (error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      await registrationListener?.remove();
      await errorListener?.remove();
      if (error) reject(error);
      else resolve();
    };

    timer = setTimeout(() => { void finish(new Error('Android push registration timed out.')); }, 15000);
    Promise.all([
      PushNotifications.addListener('registration', ({ value }) => {
        void saveDevice(value, 'android').then(() => finish()).catch(finish);
      }),
      PushNotifications.addListener('registrationError', () => {
        void finish(new Error('Android push registration failed.'));
      }),
    ]).then(([registered, failed]) => {
      registrationListener = registered;
      errorListener = failed;
      return PushNotifications.register();
    }).catch(finish);
  });
}

async function registerWebDevice() {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseVapidKey) {
    throw new Error('Web push is not configured for this deployment.');
  }
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('This browser does not support web push notifications.');
  }
  const { isSupported, getMessaging, getToken } = await import('firebase/messaging');
  if (!await isSupported()) throw new Error('Web push is not supported in this browser.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Push notification permission was not granted.');
  const registration = await navigator.serviceWorker.getRegistration('/')
    || await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  const { initializeApp, getApps } = await import('firebase/app');
  const app = getApps().find((item) => item.name === 'vci-web-push')
    || initializeApp(firebaseConfig, 'vci-web-push');
  const token = await getToken(getMessaging(app), { vapidKey: firebaseVapidKey, serviceWorkerRegistration: registration });
  if (!token) throw new Error('The browser did not provide a push token.');
  await saveDevice(token, 'web');
}

export async function registerCurrentPushDevice() {
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() !== 'android') throw new Error('Push registration is prepared for Android only.');
    await registerAndroidDevice();
    return;
  }
  await registerWebDevice();
}

export function setPushPreferenceEnabled(enabled) {
  localStorage.setItem(pushEnabledStorageKey, String(enabled));
}

export async function addAndroidPushListeners(onRoute) {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return () => {};
  const { PushNotifications } = await import('@capacitor/push-notifications');
  const [registrationListener, errorListener, actionListener] = await Promise.all([
    PushNotifications.addListener('registration', ({ value }) => {
      if (localStorage.getItem(pushEnabledStorageKey) !== 'true') return;
      void saveDevice(value, 'android').catch((error) => {
        console.error('Android push token refresh could not be saved', {
          status: error.response?.status || 'network_error',
        });
      });
    }),
    PushNotifications.addListener('registrationError', () => {
      console.error('Android push token refresh failed');
    }),
    PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
      const route = notification.data?.route;
      if (typeof route === 'string' && route.startsWith('/') && !route.startsWith('//') && !route.includes('\\')) onRoute(route);
    }),
  ]);
  return async () => {
    await Promise.all([
      registrationListener.remove(),
      errorListener.remove(),
      actionListener.remove(),
    ]);
  };
}

export async function removeCurrentPushDevice() {
  const deviceId = localStorage.getItem(deviceIdStorageKey);
  if (deviceId) {
    try {
      await api.delete(`/notifications/devices/${encodeURIComponent(deviceId)}`);
    } catch (error) {
      if (error.response?.status !== 404) throw error;
    }
    localStorage.removeItem(deviceIdStorageKey);
  }
  localStorage.removeItem(deviceKeyStorageKey);
  setPushPreferenceEnabled(false);
}
