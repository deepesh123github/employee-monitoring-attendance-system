import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconShield } from '../components/AppIcons';
import { getRoleHomePath } from '../components/ProtectedRoute';
import ThemeToggle from '../components/ThemeToggle';
import { useAuth } from '../context/AuthContext';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validateForm() {
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      return 'Email address is required.';
    }
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }
    if (!password) {
      return 'Password is required.';
    }
    if (password.length < 6) {
      return 'Password must be at least 6 characters.';
    }
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setIsSubmitting(true);

    try {
      const authenticatedUser = await login(email.trim(), password);
      navigate(getRoleHomePath(authenticatedUser?.role), { replace: true });
    } catch (err) {
      const serverMessage = err.response?.data?.message;
      setError(
        serverMessage || 'Unable to sign in. Please verify the server is running and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-split">
        <aside className="auth-showcase" aria-hidden="true">
          <div>
            <div className="auth-showcase-brand">
              <span className="brand-mark">
                <IconShield size={20} />
              </span>
              <span className="brand-title">WorkPulse EMS</span>
            </div>

            <h2 className="auth-showcase-title" style={{ marginTop: 28 }}>
              Smart workforce attendance &amp; daily productivity tracking.
            </h2>
            <p className="auth-showcase-copy">
              Manage employee shifts, breaks, leave approvals, and daily tasks from one clean,
              organized dashboard.
            </p>

            <ul className="auth-feature-list">
              <li>
                <span className="auth-feature-dot" />
                <span>Live work-hour tracking with smart idle time handling</span>
              </li>
              <li>
                <span className="auth-feature-dot" />
                <span>Simple break tracking, leave requests &amp; holiday calendars</span>
              </li>
              <li>
                <span className="auth-feature-dot" />
                <span>Clear attendance history, task progress &amp; team reports</span>
              </li>
            </ul>
          </div>

          <div className="auth-showcase-footer">
            Secure role-based access for Administrators and Employees.
          </div>
        </aside>

        <section className="auth-card" aria-labelledby="login-heading">
          <div className="auth-header">
            <div className="auth-card-top">
              <span className="auth-badge">Authorized Portal</span>
              <ThemeToggle />
            </div>
            <h1 id="login-heading" className="auth-title">
              Sign in to your account
            </h1>
            <p className="auth-subtitle">
              Use your company credentials to access your Admin or Employee workspace.
            </p>
          </div>

          {error && (
            <div className="auth-alert" role="alert">
              {error}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError('');
                }}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="password">Password</label>
              <div className="password-input-wrap">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  className="toggle-password-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isSubmitting}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" className="primary-btn" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}

export default LoginPage;
