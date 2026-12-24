import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';
export const api = axios.create({ baseURL, withCredentials: true, headers: { 'Content-Type': 'application/json' } });
const refreshClient = axios.create({ baseURL, withCredentials: true });
let accessToken = null;
let refreshRequest = null;

export function setAccessToken(token) {
  accessToken = token;
}

export function refreshSession() {
  if (!refreshRequest) {
    refreshRequest = refreshClient.post('/auth/refresh')
      .finally(() => { refreshRequest = null; });
  }
  return refreshRequest;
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
