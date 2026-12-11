import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import NotificationBell from './NotificationBell';
import { useAuth } from '../context/AuthContext';

function AppLayout() {
  const { user, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="app-frame">
      <header className="top-nav">
        <div className="top-nav-brand">
          <span className="brand-title">Employee Monitoring</span>
          <span className="role-pill">{user?.role}</span>
        </div>

        <nav className="top-nav-links" aria-label="Role navigation">
          {user?.role === 'admin' && (
            <>
              <NavLink
                to="/admin"
                end
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Admin Workspace
              </NavLink>
              <NavLink
                to="/admin/employees"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Employees
              </NavLink>
              <NavLink
                to="/admin/break-types"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Break Types
              </NavLink>
              <NavLink
                to="/admin/tasks"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Tasks
              </NavLink>
              <NavLink
                to="/admin/leaves"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Leaves
              </NavLink>
              <NavLink
                to="/admin/holidays"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Holidays
              </NavLink>
              <NavLink
                to="/admin/reports"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Reports
              </NavLink>
              <NavLink
                to="/admin/work-logs"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Work Logs
              </NavLink>
              <NavLink
                to="/admin/task-timers"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Task Timers
              </NavLink>
            </>
          )}
          {user?.role === 'employee' && (
            <>
              <NavLink
                to="/employee"
                end
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Employee Workspace
              </NavLink>
              <NavLink
                to="/employee/attendance"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Attendance
              </NavLink>
              <NavLink
                to="/employee/breaks"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Breaks
              </NavLink>
              <NavLink
                to="/employee/leaves"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Leaves
              </NavLink>
              <NavLink
                to="/employee/tasks"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                My Tasks
              </NavLink>
              <NavLink
                to="/employee/task-timer"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Task Timer
              </NavLink>
              <NavLink
                to="/employee/work-logs"
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
              >
                Work Logs
              </NavLink>
            </>
          )}
        </nav>

        <div className="top-nav-actions">
          <NotificationBell />
          <span className="nav-user-name">{user?.name}</span>
          <button
            type="button"
            className="nav-logout-btn"
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? 'Signing out...' : 'Log out'}
          </button>
        </div>
      </header>

      <main className="page-shell">
        <Outlet />
      </main>
    </div>
  );
}

export default AppLayout;
