import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const homeByRole = {
  owner: '/owner/dashboard',
  admin: '/admin/dashboard',
  teacher: '/teacher/dashboard',
  student: '/student/dashboard',
};

export default function ProtectedRoute({ children }) {
  const { user, ready } = useAuth();
  const location = useLocation();

  if (!ready) {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Checking secure session…</div>;
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  const routeRole = location.pathname.split('/')[1];
  if (Object.hasOwn(homeByRole, routeRole) && routeRole !== user.role) return <Navigate to={homeByRole[user.role]} replace />;
  if (user.mustChangePassword && location.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  return children;
}

export { homeByRole };
