import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell.jsx';
import ProtectedRoute, { homeByRole } from './components/ProtectedRoute.jsx';
import { useAuth } from './context/AuthContext.jsx';
import LoginPage from './pages/LoginPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import WorkspacePage from './pages/WorkspacePage.jsx';

function HomeRedirect() {
  const { user, ready } = useAuth();
  if (!ready) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading secure portal…</div>;
  return <Navigate to={user ? homeByRole[user.role] : '/login'} replace />;
}

export default function App() {
  const dark = localStorage.getItem('vci-theme') === 'dark';
  if (dark) document.documentElement.classList.add('dark');
  return <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/reset-password" element={<LoginPage />} />
    <Route path="/change-password" element={<ProtectedRoute><ChangePasswordPage /></ProtectedRoute>} />
    <Route path="/" element={<HomeRedirect />} />
    <Route path="/:role" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
      <Route path=":section" element={<WorkspacePage />} />
    </Route>
    <Route path="*" element={<HomeRedirect />} />
  </Routes>;
}
