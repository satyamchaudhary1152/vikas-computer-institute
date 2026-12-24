import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, CheckCheck, Settings2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api, subscribeToNotificationStream } from '../services/api.js';
import { registerCurrentPushDevice, removeCurrentPushDevice, setPushPreferenceEnabled } from '../services/pushDevices.js';

const emptyPreferences = {
  inApp: true,
  push: false,
  sms: false,
  smsOptIn: false,
  whatsapp: false,
  whatsappOptIn: false,
  mutedCategories: [],
};
const categories = ['admission', 'fees', 'academic', 'announcement', 'system'];
const roleHome = { owner: '/owner/dashboard', admin: '/admin/dashboard', teacher: '/teacher/dashboard', student: '/student/dashboard' };

function safeRoute(notification, role) {
  const route = notification.data?.route;
  return typeof route === 'string' && route.startsWith('/') && !route.startsWith('//') && !route.includes('\\')
    ? route
    : roleHome[role] || '/login';
}

function PreferencesPanel({ onBack }) {
  const [preferences, setPreferences] = useState(emptyPreferences);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/notifications/preferences')
      .then(({ data }) => {
        if (active) {
          setPreferences({ ...emptyPreferences, ...data.data });
          setPushPreferenceEnabled(Boolean(data.data.push));
        }
      })
      .catch(() => { if (active) setError('Notification preferences could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function update(key, value) {
    setPreferences((current) => ({ ...current, [key]: value }));
    setMessage('');
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    const previousPush = preferences.push;
    const payload = {
      inApp: preferences.inApp,
      push: preferences.push,
      sms: preferences.sms,
      smsOptIn: preferences.smsOptIn,
      whatsapp: preferences.whatsapp,
      whatsappOptIn: preferences.whatsappOptIn,
      mutedCategories: preferences.mutedCategories,
    };
    try {
      const { data } = await api.patch('/notifications/preferences', payload);
      setPreferences({ ...emptyPreferences, ...data.data });
      setPushPreferenceEnabled(Boolean(data.data.push));
      if (previousPush && !data.data.push) {
        try {
          await removeCurrentPushDevice();
        } catch {
          setError('Preferences were saved, but this device could not be removed from push delivery.');
          return;
        }
      }
      setMessage('Preferences saved.');
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Preferences could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function registerDevice() {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await registerCurrentPushDevice();
      setMessage('This device is registered for push notifications.');
    } catch (requestError) {
      setError(requestError.message || 'This device could not be registered for push notifications.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status" className="p-5 text-sm text-slate-500">Loading preferences…</p>;
  return <form onSubmit={save} className="space-y-4 p-4">
    <div className="flex items-center justify-between"><button type="button" onClick={onBack} className="text-sm font-semibold text-forest">← Notifications</button><h3 className="text-sm font-semibold">Delivery preferences</h3></div>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={preferences.inApp} onChange={(event) => update('inApp', event.target.checked)} className="mt-0.5 accent-forest" /><span><span className="font-medium">In-app notifications</span><span className="block text-xs text-slate-500">Keep updates in your account inbox.</span></span></label>
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={preferences.push} onChange={(event) => update('push', event.target.checked)} className="mt-0.5 accent-forest" /><span><span className="font-medium">Push notifications</span><span className="block text-xs text-slate-500">Requires permission and device registration.</span></span></label>
    {preferences.push && <button type="button" disabled={saving} onClick={registerDevice} className="ml-6 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50 dark:border-[#35483e]">Register this device</button>}
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={preferences.sms} onChange={(event) => update('sms', event.target.checked)} className="mt-0.5 accent-forest" /><span><span className="font-medium">SMS delivery</span><span className="block text-xs text-slate-500">Optional provider charges may apply.</span></span></label>
    {preferences.sms && <label className="ml-6 flex items-start gap-2 text-xs"><input type="checkbox" checked={preferences.smsOptIn} onChange={(event) => update('smsOptIn', event.target.checked)} className="mt-0.5 accent-forest" />I consent to receive institute updates by SMS.</label>}
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={preferences.whatsapp} onChange={(event) => update('whatsapp', event.target.checked)} className="mt-0.5 accent-forest" /><span><span className="font-medium">WhatsApp delivery</span><span className="block text-xs text-slate-500">Requires an approved template and configured provider.</span></span></label>
    {preferences.whatsapp && <label className="ml-6 flex items-start gap-2 text-xs"><input type="checkbox" checked={preferences.whatsappOptIn} onChange={(event) => update('whatsappOptIn', event.target.checked)} className="mt-0.5 accent-forest" />I consent to receive institute updates by WhatsApp.</label>}
    <fieldset><legend className="text-xs font-semibold">Mute categories</legend><div className="mt-2 grid grid-cols-2 gap-2">{categories.map((category) => <label key={category} className="flex items-center gap-2 text-xs capitalize"><input type="checkbox" checked={preferences.mutedCategories.includes(category)} onChange={(event) => update('mutedCategories', event.target.checked ? [...preferences.mutedCategories, category] : preferences.mutedCategories.filter((item) => item !== category))} className="accent-forest" />{category}</label>)}</div></fieldset>
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    {message && <p role="status" className="text-xs text-emerald-700">{message}</p>}
    <button disabled={saving} className="w-full rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save preferences'}</button>
  </form>;
}

export function NotificationCenter() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [streamUnavailable, setStreamUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const load = async () => {
      try {
        const { data } = await api.get('/notifications?limit=20');
        if (!active) return;
        setItems(data.data);
        setUnreadCount(data.meta?.unreadCount || 0);
        setError('');
      } catch {
        if (active) setError('Notifications could not be loaded.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = setInterval(load, 30000);
    void subscribeToNotificationStream((notification) => {
      if (!active) return;
      setStreamUnavailable(false);
      setItems((current) => {
        if (current.some((item) => item._id === notification._id)) return current;
        return [notification, ...current].slice(0, 20);
      });
      setUnreadCount((current) => current + 1);
    }, () => {
      if (active) setStreamUnavailable(true);
    }, controller.signal);
    return () => {
      active = false;
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  async function markRead(id) {
    try {
      const { data } = await api.patch(`/notifications/${id}/read`);
      setItems((current) => current.map((item) => item._id === id ? data.data : item));
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Notification could not be marked read.');
    }
  }

  async function markAllRead() {
    try {
      await api.post('/notifications/read-all');
      setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      setUnreadCount(0);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Notifications could not be marked read.');
    }
  }

  return <div className="relative">
    <button type="button" onClick={() => { setOpen((current) => !current); setShowPreferences(false); }} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} aria-expanded={open} aria-haspopup="dialog" className="relative rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-[#35483e] dark:text-slate-300 dark:hover:bg-[#26372f]">
      <Bell size={17} />
      {unreadCount > 0 && <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-5 text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}
    </button>
    {open && <section role="dialog" aria-label="Notifications" className="fixed right-2 top-16 z-50 w-[min(92vw,24rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#35483e] dark:bg-[#1a2721] sm:absolute sm:right-0 sm:top-12">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[#2b3b33]">
        <h2 className="font-semibold">{showPreferences ? 'Preferences' : 'Notifications'}</h2>
        <div className="flex items-center gap-1">
          {!showPreferences && <><button type="button" onClick={markAllRead} aria-label="Mark all notifications read" title="Mark all read" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#26372f]"><CheckCheck size={16} /></button><button type="button" onClick={() => setShowPreferences(true)} aria-label="Notification preferences" title="Preferences" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#26372f]"><Settings2 size={16} /></button></>}
          <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#26372f]"><X size={16} /></button>
        </div>
      </div>
      {showPreferences ? <PreferencesPanel onBack={() => setShowPreferences(false)} /> : <>
        {streamUnavailable && <p className="bg-amber-50 px-4 py-2 text-xs text-amber-900">Live updates are reconnecting; inbox refreshes periodically.</p>}
        {error && <p role="alert" className="px-4 py-2 text-xs text-red-700">{error}</p>}
        <div className="max-h-[min(70vh,32rem)] overflow-y-auto">
          {loading && <p role="status" className="p-5 text-sm text-slate-500">Loading notifications…</p>}
          {!loading && !items.length && <div className="p-7 text-center"><Bell size={20} className="mx-auto text-slate-400" /><p className="mt-2 text-sm font-medium">You are all caught up</p><p className="mt-1 text-xs text-slate-500">New institute updates will appear here.</p></div>}
          {items.map((item) => <article key={item._id} className={`border-b border-slate-100 p-4 last:border-0 dark:border-[#2b3b33] ${item.readAt ? '' : 'bg-[#f5f8ee] dark:bg-[#223129]'}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0"><p className="text-sm font-semibold">{item.title}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-600 dark:text-slate-300">{item.body}</p><time className="mt-2 block text-[11px] text-slate-400" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></div>
              <div className="flex shrink-0 items-center gap-1">
                <Link to={safeRoute(item, user.role)} onClick={() => { setOpen(false); if (!item.readAt) void markRead(item._id); }} aria-label={`Open ${item.title}`} className="rounded-lg p-2 text-forest hover:bg-white dark:hover:bg-[#1a2721]"><Check size={15} /></Link>
                {!item.readAt && <button type="button" onClick={() => markRead(item._id)} aria-label={`Mark ${item.title} read`} className="rounded-lg p-2 text-slate-500 hover:bg-white dark:hover:bg-[#1a2721]"><CheckCheck size={15} /></button>}
              </div>
            </div>
          </article>)}
        </div>
      </>}
    </section>}
  </div>;
}
