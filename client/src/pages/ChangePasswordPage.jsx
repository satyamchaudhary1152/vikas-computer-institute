import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { homeByRole } from '../components/ProtectedRoute.jsx';

export default function ChangePasswordPage() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/change-password', { currentPassword, password });
      await signOut();
      navigate('/login', { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Password could not be changed');
    } finally {
      setLoading(false);
    }
  }
  if (!user) return null;
  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-5 dark:bg-[#111a16]">
      <form onSubmit={submit} className="surface w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-card md:p-9">
        <p className="text-xs font-bold uppercase tracking-[.16em] text-forest">Secure your account</p>
        <h1 className="mt-2 text-2xl font-semibold">Change temporary password</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Set a new password before continuing to your {user.role} workspace.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <label className="mt-5 block text-sm font-medium">Current password<input required type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-transparent px-4 py-3" /></label>
        <label className="mt-4 block text-sm font-medium">New password<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-transparent px-4 py-3" /></label>
        <button disabled={loading} className="mt-6 w-full rounded-xl bg-forest px-4 py-3 font-semibold text-white disabled:opacity-60">{loading ? 'Saving…' : 'Update password'}</button>
        <button type="button" onClick={() => navigate(homeByRole[user.role])} className="mt-3 w-full text-sm text-slate-400">Cancel</button>
      </form>
    </main>
  );
}
