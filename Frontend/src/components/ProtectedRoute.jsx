import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function getRoleHomePath(role) {
  return role === 'admin' ? '/admin' : '/employee';
}

function ProtectedRoute({ allowedRoles, children }) {
  const { user, isAuthenticated, isCheckingAuth } = useAuth();
  const location = useLocation();

  if (isCheckingAuth) {
    return (
      <main className="auth-shell">
        <section className="session-card">
          <p className="auth-subtitle">Checking active session...</p>
        </section>
      </main>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
  }

  return children ?? <Outlet />;
}

export default ProtectedRoute;
