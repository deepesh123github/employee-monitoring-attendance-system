import { Link, useLocation } from 'react-router-dom';
import { getRoleHomePath } from '../components/ProtectedRoute';
import { useAuth } from '../context/AuthContext';

function UnauthorizedPage() {
  const { user } = useAuth();
  const location = useLocation();
  const attemptedPath = location.state?.from;
  const homePath = getRoleHomePath(user?.role);

  return (
    <section
      className="workspace-card workspace-card-narrow"
      aria-labelledby="unauthorized-heading"
    >
      <div className="auth-header">
        <span className="auth-badge">403 — Access Denied</span>
        <h1 id="unauthorized-heading" className="auth-title">
          Unauthorized Access
        </h1>
        <p className="auth-subtitle">
          Your account ({user?.role}) does not have permission to view{' '}
          {attemptedPath ? <code>{attemptedPath}</code> : 'this page'}.
        </p>
      </div>

      <Link to={homePath} className="primary-btn link-btn">
        Return to {user?.role === 'admin' ? 'Admin Workspace' : 'Employee Workspace'}
      </Link>
    </section>
  );
}

export default UnauthorizedPage;
