import { getApps, initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { firebaseConfig } from './config/firebase.js';

const cacheName = 'vci-static-v1';
const firebaseReady = firebaseConfig.apiKey
  && firebaseConfig.projectId
  && firebaseConfig.messagingSenderId
  && firebaseConfig.appId;

if (firebaseReady) {
  const app = getApps().find((item) => item.name === 'vci-web-push')
    || initializeApp(firebaseConfig, 'vci-web-push');
  onBackgroundMessage(getMessaging(app), (payload) => {
    self.registration.showNotification('Vikas Computer Institute', {
      body: 'You have a new institute update. Sign in to view it.',
      icon: '/assets/pwa-icon-192.png',
      data: { route: payload.data?.route || '/login' },
    });
  });
}

function safeRoute(route) {
  return typeof route === 'string' && route.startsWith('/') && !route.startsWith('//') && !route.includes('\\')
    ? route
    : '/login';
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([
    '/',
    '/offline.html',
    '/manifest.webmanifest',
    '/assets/pwa-icon-192.png',
  ])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith('vci-static-') && key !== cacheName).map((key) => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const route = safeRoute(event.notification.data?.route);
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
    for (const client of clients) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.navigate(route);
        return client.focus();
      }
    }
    return self.clients.openWindow(route);
  }));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (
      await caches.match('/offline.html') || new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } })
    )));
    return;
  }
  if (url.pathname === '/manifest.webmanifest' || url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.open(cacheName).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    }));
  }
});
