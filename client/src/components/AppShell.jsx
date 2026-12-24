import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity, BookOpen, Boxes, Brain, CalendarClock, ClipboardList,
  GraduationCap, LayoutDashboard, LogOut, Menu, Moon, Settings2, ShieldCheck,
  Sun, Users, Wallet, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { NotificationCenter } from './NotificationCenter.jsx';
import { addAndroidPushListeners, removeCurrentPushDevice } from '../services/pushDevices.js';
import { institute } from '../config/institute.js';

const navigation = {
  owner: [
    ['dashboard', 'Overview', LayoutDashboard],
    ['courses', 'Courses', BookOpen],
    ['subjects', 'Subjects', Boxes],
    ['batches', 'Batches', GraduationCap],
    ['enrollments', 'Admissions', Users],
    ['users', 'People & accounts', ShieldCheck],
    ['teacher-assignments', 'Teaching assignments', Activity],
    ['attendance', 'Attendance', CalendarClock],
    ['fees', 'Fees & payments', Wallet],
    ['materials', 'Study materials', BookOpen],
    ['assignments', 'Assignments', ClipboardList],
    ['tests', 'MCQ tests', Brain],
    ['announcements', 'Announcements', Activity],
    ['website-content', 'Website content', BookOpen],
    ['institute-settings', 'Institute settings', Settings2],
  ],
  admin: [
    ['dashboard', 'Overview', LayoutDashboard],
    ['users', 'Credentials', ShieldCheck],
    ['announcements', 'Announcements', Activity],
    ['website-content', 'Website content', BookOpen],
  ],
  teacher: [
    ['dashboard', 'Overview', LayoutDashboard],
    ['teacher-batches', 'My batches', GraduationCap],
    ['teacher-students', 'My students', Users],
    ['my-record', 'My profile', ShieldCheck],
    ['attendance', 'Attendance', CalendarClock],
    ['fees', 'Payment entry', Wallet],
    ['materials', 'Study materials', BookOpen],
    ['assignments', 'Assignments', ClipboardList],
    ['tests', 'MCQ tests', Brain],
  ],
  student: [
    ['dashboard', 'My learning', LayoutDashboard],
    ['my-record', 'My profile', Users],
    ['attendance', 'My attendance', CalendarClock],
    ['fees', 'My fees', Wallet],
    ['materials', 'Study materials', BookOpen],
    ['assignments', 'Assignments', ClipboardList],
    ['tests', 'MCQ tests', Brain],
  ],
};

export function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('vci-theme') === 'dark');
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('vci-theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    const showUpdate = () => setUpdateAvailable(true);
    const reloadAfterUpdate = () => window.location.reload();
    window.addEventListener('vci:pwa-update', showUpdate);
    window.addEventListener('vci:pwa-controller-changed', reloadAfterUpdate);
    return () => {
      window.removeEventListener('vci:pwa-update', showUpdate);
      window.removeEventListener('vci:pwa-controller-changed', reloadAfterUpdate);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let removeListeners;
    addAndroidPushListeners((route) => navigate(route))
      .then((remove) => {
        if (active) removeListeners = remove;
        else void remove();
      })
      .catch((error) => {
        console.error('Android push listeners could not be initialized', {
          status: error.response?.status || error.name || 'unknown',
        });
      });
    return () => {
      active = false;
      if (removeListeners) void removeListeners();
    };
  }, [navigate]);

  function toggleTheme() {
    setDark((current) => !current);
  }

  async function logout() {
    try {
      await removeCurrentPushDevice();
    } catch (error) {
      console.error('Push device could not be revoked during sign-out', {
        status: error.response?.status || 'network_error',
      });
    }
    await signOut();
    navigate('/login', { replace: true });
  }

  async function applyUpdate() {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    else window.location.reload();
  }

  const items = navigation[user.role] || [];
  return (
    <div className="min-h-screen bg-canvas text-ink transition-colors dark:bg-[#111a16] dark:text-slate-100">
      {menuOpen && <button aria-label="Close navigation" className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)} />}
      {updateAvailable && <div role="status" className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-3 bg-forest px-4 py-2 text-sm text-white shadow-lg"><span>A new version is available.</span><button onClick={applyUpdate} className="rounded-lg bg-white/15 px-3 py-1 font-semibold hover:bg-white/25">Update now</button><button aria-label="Dismiss update notice" onClick={() => setUpdateAvailable(false)} className="p-1"><X size={15} /></button></div>}
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col border-r border-slate-200 bg-white px-4 py-5 transition-transform dark:border-[#2b3b33] dark:bg-[#1a2721] lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <img className="h-10 w-10 rounded-xl object-contain" src={institute.logo} alt={`${institute.name} logo`} />
            <div><p className="text-sm font-bold leading-tight">Vikas Computer</p><p className="text-xs text-slate-500 dark:text-slate-400">Institute portal</p></div>
          </div>
          <button className="rounded-lg p-2 text-slate-500 lg:hidden" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="mt-8 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">{user.role} workspace</div>
        <nav className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto">
          {items.map(([path, label, Icon]) => {
            const href = `/${user.role}/${path}`;
            return <NavLink key={path} to={href} onClick={() => setMenuOpen(false)} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-forest text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#26372f]'}`}><Icon size={17} />{label}</NavLink>;
          })}
        </nav>
        <div className="rounded-2xl bg-[#f5f6f2] p-3 dark:bg-[#223129]">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-lime font-bold text-forest">{user.name?.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0"><p className="truncate text-sm font-semibold">{user.name}</p><p className="text-xs capitalize text-slate-500 dark:text-slate-400">{user.role}</p></div>
          </div>
          <button onClick={logout} className="mt-3 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-[#1a2721]"><LogOut size={15} />Sign out</button>
        </div>
      </aside>
      <div className="min-h-screen lg:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:px-8 dark:border-[#2b3b33] dark:bg-[#1a2721]/90">
          <div className="flex items-center gap-3">
            <button aria-label="Open navigation" className="rounded-lg p-2 hover:bg-slate-100 lg:hidden dark:hover:bg-[#26372f]" onClick={() => setMenuOpen(true)}><Menu size={19} /></button>
            <div><p className="text-sm font-semibold">{institute.name}</p><p className="text-xs text-slate-500 dark:text-slate-400">Single-branch institute management</p></div>
          </div>
          <div className="flex items-center gap-2"><NotificationCenter /><button onClick={toggleTheme} aria-label={`Switch to ${dark ? 'light' : 'dark'} theme`} className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50 dark:border-[#35483e] dark:text-slate-300 dark:hover:bg-[#26372f]">{dark ? <Sun size={17} /> : <Moon size={17} />}</button></div>
        </header>
        <main className="mx-auto w-full max-w-[1440px] px-4 py-7 md:px-8 md:py-9"><Outlet /></main>
        <footer className="px-8 pb-6 text-center text-xs text-slate-400">{institute.tagline}</footer>
      </div>
    </div>
  );
}
