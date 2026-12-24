const streams = new Map();

export function attachNotificationStream(userId, response) {
  const key = String(userId);
  const current = streams.get(key) || new Set();
  current.add(response);
  streams.set(key, current);
  return () => {
    current.delete(response);
    if (current.size === 0) streams.delete(key);
  };
}

export function publishNotification(userId, notification) {
  const listeners = streams.get(String(userId));
  if (!listeners) return;
  const message = `data: ${JSON.stringify({
    _id: String(notification._id),
    title: notification.title,
    body: notification.body,
    category: notification.category,
    data: notification.data || {},
    createdAt: notification.createdAt,
  })}\n\n`;
  for (const response of listeners) {
    if (response.destroyed || response.writableEnded) {
      listeners.delete(response);
      continue;
    }
    response.write(message);
  }
  if (listeners.size === 0) streams.delete(String(userId));
}

export function closeNotificationStreams() {
  for (const listeners of streams.values()) {
    for (const response of listeners) response.end();
  }
  streams.clear();
}
