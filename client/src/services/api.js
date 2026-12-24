import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';
export const api = axios.create({ baseURL, withCredentials: true, headers: { 'Content-Type': 'application/json' } });
const refreshClient = axios.create({ baseURL, withCredentials: true });
let accessToken = null;
let refreshRequest = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function refreshSession() {
  if (!refreshRequest) {
    refreshRequest = refreshClient.post('/auth/refresh')
      .finally(() => { refreshRequest = null; });
  }
  return refreshRequest;
}

function waitForReconnect(signal, milliseconds) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}

export async function subscribeToNotificationStream(onNotification, onError, signal) {
  let failures = 0;
  const url = `${baseURL.replace(/\/$/, '')}/notifications/stream`;
  while (!signal.aborted) {
    try {
      const request = () => fetch(url, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        credentials: 'include',
        signal,
      });
      let response = await request();
      if (response.status === 401) {
        try {
          const { data } = await refreshSession();
          if (signal.aborted) return;
          setAccessToken(data.data.accessToken);
          response = await request();
        } catch {
          if (signal.aborted) return;
          window.dispatchEvent(new Event('vci:session-expired'));
          throw new Error('Notification stream session expired');
        }
      }
      if (response.status === 401) {
        setAccessToken(null);
        window.dispatchEvent(new Event('vci:session-expired'));
        throw new Error('Notification stream session expired');
      }
      if (!response.ok || !response.body) throw new Error(`Notification stream unavailable (${response.status})`);
      failures = 0;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.search(/\r?\n\r?\n/);
        while (boundary >= 0) {
          const frame = buffer.slice(0, boundary);
          const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
          buffer = buffer.slice(boundary + separator.length);
          const data = frame.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
          if (data) {
            try {
              onNotification(JSON.parse(data));
            } catch {
              onError(new Error('The notification stream sent an invalid event.'));
            }
          }
          boundary = buffer.search(/\r?\n\r?\n/);
        }
      }
      if (!signal.aborted) throw new Error('Notification stream closed');
    } catch (error) {
      if (signal.aborted) return;
      failures += 1;
      onError(error);
      await waitForReconnect(signal, Math.min(30000, 1000 * (2 ** Math.min(failures, 5))));
    }
  }
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use((response) => response, async (error) => {
  const original = error.config;
  const authRoute = original?.url?.startsWith('/auth/');
  if (error.response?.status !== 401 || !original || original._retried || authRoute) throw error;
  original._retried = true;
  try {
    const { data } = await refreshSession();
    const token = data.data.accessToken;
    accessToken = token;
    original.headers.Authorization = `Bearer ${token}`;
    return api(original);
  } catch (refreshError) {
    accessToken = null;
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('vci:session-expired'));
    throw refreshError;
  }
});
