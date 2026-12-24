import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { homeByRole } from '../components/ProtectedRoute.jsx';
import { institute } from '../config/institute.js';

function getError(error) {
  return error.response?.data?.error || 'Unable to complete that request. Please try again.';
}

export default function LoginPage() {
  const { signIn, authError } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const resetToken = params.get('token') || new URLSearchParams(location.hash.slice(1)).get('token');
  const [view, setView] = useState(resetToken ? 'reset' : 'login');
  const [loginId, setLoginId] = useState(() => localStorage.getItem('vci-remembered-login') || '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => localStorage.getItem('vci-remember-login') === 'true');
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [developmentResetToken, setDevelopmentResetToken] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submitLogin(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await signIn(loginId.trim(), password);
      if (remember) {
        localStorage.setItem('vci-remember-login', 'true');
        localStorage.setItem('vci-remembered-login', loginId.trim());
      } else {
        localStorage.removeItem('vci-remember-login');
        localStorage.removeItem('vci-remembered-login');
      }
      navigate(user.mustChangePassword ? '/change-password' : (location.state?.from?.pathname || homeByRole[user.role]), { replace: true });
    } catch (requestError) {
      setError(getError(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function requestReset(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/forgot-password', { loginId: loginId.trim() });
      setNotice(data.data.message);
      setDevelopmentResetToken(data.data.developmentResetToken || '');
    } catch (requestError) {
      setError(getError(requestError));
    } finally {
      setLoading(false);
    }
  }

  async function reset(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post('/auth/reset-password', { token: resetToken, password: newPassword });
      setNotice(data.data.message);
      setView('login');
      navigate('/login', { replace: true });
    } catch (requestError) {
      setError(getError(requestError));
    } finally {
      setLoading(false);
    }
  }

  const isLogin = view === 'login';
  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden overflow-hidden bg-forest p-12 text-white lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div className="absolute -right-36 -top-32 h-[460px] w-[460px] rounded-full border border-white/10" />
        <div className="absolute -right-20 -top-16 h-[330px] w-[330px] rounded-full border border-white/10" />
        <div className="relative flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center overflow-hidden rounded-2xl bg-white"><img src={institute.logo} alt="" className="h-full w-full object-contain p-1" /></div>
          <div><p className="font-semibold">{institute.name}</p><p className="text-xs text-white/65">Learning & management portal</p></div>
        </div>
        <div className="relative max-w-xl">
          <span className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-medium text-lime">Practical education, made personal</span>
          <h1 className="mt-7 text-4xl font-semibold leading-[1.15] tracking-tight xl:text-5xl">Build skills.<br />Shape your future.</h1>
          <p className="mt-5 max-w-md text-base leading-7 text-white/70">A secure space for students, teachers, and institute administrators to stay connected with learning.</p>
        </div>
        <div className="relative flex items-center justify-between border-t border-white/15 pt-5 text-xs text-white/60">
          <span>{institute.tagline}</span><span>{institute.headquarters}</span>
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[410px]">
          <div className="mb-9 flex items-center gap-3 lg:hidden">
            <img className="h-11 w-11 rounded-xl object-contain" src={institute.logo} alt={`${institute.name} logo`} />
            <div><p className="text-sm font-bold">{institute.name}</p><p className="text-xs text-slate-500">Learning portal</p></div>
          </div>
          <div className="mb-8">
            <div className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-[#eef4e4] text-forest">{isLogin ? <ShieldCheck size={21} /> : <KeyRound size={20} />}</div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-forest">{institute.name}</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-ink">
              {view === 'login' ? 'Welcome back' : view === 'forgot' ? 'Reset your password' : 'Choose a new password'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {isLogin ? 'Sign in with the credentials provided by your institute.' : view === 'forgot' ? 'Enter your login ID to request password reset instructions.' : 'Use at least 12 characters for your new password.'}
            </p>
          </div>

          {(error || authError) && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error || authError}</div>}
          {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}{developmentResetToken && <Link className="mt-2 block font-semibold underline" to={`/reset-password#token=${encodeURIComponent(developmentResetToken)}`}>Continue to local password reset</Link>}</div>}

          {isLogin && <form onSubmit={submitLogin} className="space-y-5">
            <label className="block text-sm font-medium text-slate-700">Login ID
              <span className="relative mt-2 block">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                <input autoComplete="username" required maxLength={80} value={loginId} onChange={(event) => setLoginId(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 outline-none transition focus:border-forest focus:ring-4 focus:ring-forest/10" placeholder="Enter your login ID" />
              </span>
            </label>
            <label className="block text-sm font-medium text-slate-700">Password
              <span className="relative mt-2 block">
                <LockKeyhole className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                <input autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} type={showPassword ? 'text' : 'password'} className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-12 outline-none transition focus:border-forest focus:ring-4 focus:ring-forest/10" placeholder="Enter your password" />
                <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700">{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </span>
            </label>
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-forest" />Remember login ID</label>
              <button type="button" className="text-xs font-semibold text-forest hover:underline" onClick={() => { setView('forgot'); setNotice(''); setError(''); }}>Forgot password?</button>
            </div>
            <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#102f27] disabled:cursor-not-allowed disabled:opacity-60">{loading ? 'Signing in…' : 'Sign in'} {!loading && <ArrowRight size={17} />}</button>
          </form>}

          {view === 'forgot' && <form onSubmit={requestReset} className="space-y-5">
            <label className="block text-sm font-medium text-slate-700">Login ID<input autoComplete="username" required value={loginId} onChange={(event) => setLoginId(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-forest focus:ring-4 focus:ring-forest/10" placeholder="Your institute login ID" /></label>
            <button disabled={loading} className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-semibold text-white disabled:opacity-60">{loading ? 'Submitting…' : 'Request reset instructions'}</button>
            <button type="button" onClick={() => { setView('login'); setNotice(''); setError(''); }} className="w-full text-sm font-medium text-slate-500 hover:text-forest">Back to sign in</button>
          </form>}

          {view === 'reset' && <form onSubmit={reset} className="space-y-5">
            <label className="block text-sm font-medium text-slate-700">New password<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-4 py-3 outline-none focus:border-forest focus:ring-4 focus:ring-forest/10" placeholder="12–72 characters" /></label>
            <button disabled={loading} className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-semibold text-white disabled:opacity-60">{loading ? 'Updating…' : 'Update password'}</button>
            <Link to="/login" className="block text-center text-sm font-medium text-slate-500 hover:text-forest">Back to sign in</Link>
          </form>}
          <p className="mt-9 text-center text-xs text-slate-400">Access is provided by {institute.name}. New accounts are created by institute staff.</p>
        </div>
      </section>
    </div>
  );
}
