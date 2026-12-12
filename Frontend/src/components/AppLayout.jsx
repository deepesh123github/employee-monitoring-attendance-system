import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  IconBarChart,
  IconCalendar,
  IconCheckSquare,
  IconClipboard,
  IconClock,
  IconClose,
  IconCoffee,
  IconDashboard,
  IconLogout,
  IconMenu,
  IconShield,
  IconSun,
  IconUserCheck,
  IconUsers,
} from './AppIcons';
import NotificationBell from './NotificationBell';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '../context/AuthContext';

const ADMIN_NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { to: '/admin', end: true, label: 'Admin Workspace', Icon: IconDashboard },
      { to: '/admin/reports', label: 'Reports & Analytics', Icon: IconBarChart },
    ],
  },
  {
    label: 'People & Schedules',
    items: [
      { to: '/admin/employees', label: 'Employees', Icon: IconUsers },
      { to: '/admin/leaves', label: 'Leaves', Icon: IconCalendar },
      { to: '/admin/holidays', label: 'Holidays', Icon: IconSun },
      { to: '/admin/break-types', label: 'Break Types', Icon: IconCoffee },
    ],
  },
  {
    label: 'Operations & Tracking',
    items: [
      { to: '/admin/tasks', label: 'Tasks', Icon: IconCheckSquare },
      { to: '/admin/task-timers', label: 'Task Timers', Icon: IconClock },
      { to: '/admin/work-logs', label: 'Work Logs', Icon: IconClipboard },
    ],
  },
];

const EMPLOYEE_NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [{ to: '/employee', end: true, label: 'Employee Workspace', Icon: IconDashboard }],
  },
  {
    label: 'Time & Attendance',
    items: [
      { to: '/employee/attendance', label: 'Attendance', Icon: IconUserCheck },
      { to: '/employee/breaks', label: 'Breaks', Icon: IconCoffee },
      { to: '/employee/leaves', label: 'Leaves', Icon: IconCalendar },
    ],
  },
  {
    label: 'Tasks & Records',
    items: [
      { to: '/employee/tasks', label: 'My Tasks', Icon: IconCheckSquare },
      { to: '/employee/task-timer', label: 'Task Timer', Icon: IconClock },
      { to: '/employee/work-logs', label: 'Work Logs', Icon: IconClipboard },
    ],
  },
];

const ROUTE_TITLES = {
  '/admin': 'Admin Dashboard',
  '/admin/employees': 'Employees',
  '/admin/break-types': 'Break Types Management',
  '/admin/tasks': 'Task Assignment',
  '/admin/leaves': 'Leave Management',
  '/admin/holidays': 'Holiday Management',
  '/admin/reports': 'Reports & Summaries',
  '/admin/work-logs': 'Employee Work Logs',
  '/admin/task-timers': 'Task Timer Monitoring',
  '/employee': 'Employee Workspace',
  '/employee/attendance': 'Attendance & History',
  '/employee/breaks': 'Breaks & History',
  '/employee/leaves': 'My Leave Requests',
  '/employee/tasks': 'Assigned Tasks',
  '/employee/task-timer': 'Task Timer',
  '/employee/work-logs': 'My Work Logs',
  '/notifications': 'Notifications',
  '/unauthorized': 'Unauthorized Access',
};

function getInitials(name = '') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navGroups = useMemo(
    () => (user?.role === 'admin' ? ADMIN_NAV_GROUPS : EMPLOYEE_NAV_GROUPS),
    [user?.role]
  );

  const currentTitle = ROUTE_TITLES[location.pathname] || 'Workforce EMS';
  const initials = getInitials(user?.name);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    function handleEscape(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [mobileMenuOpen]);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div className="app-shell">
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`sidebar${mobileMenuOpen ? ' sidebar-open' : ''}`}
        aria-label="Sidebar navigation"
      >
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="brand-mark">
              <IconShield size={20} />
            </span>
            <div className="sidebar-brand-text">
              <span className="brand-title">WorkPulse EMS</span>
              <span className="brand-sub">Attendance &amp; Ops</span>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <IconClose size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Role navigation">
          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="sidebar-group-label">{group.label}</div>
              <div className="sidebar-group-list">
                {group.items.map((item) => {
                  const NavIcon = item.Icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `sidebar-link${isActive ? ' sidebar-link-active' : ''}`
                      }
                    >
                      <NavIcon size={17} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-avatar" aria-hidden="true">
            {initials}
          </div>
          <div className="sidebar-user-meta">
            <div className="sidebar-user-name">{user?.name || 'User'}</div>
            <div className="sidebar-user-role">
              {user?.role}
              {user?.department ? ` · ${user.department}` : ''}
            </div>
          </div>
        </div>
      </aside>

      <div className="app-main">
        <header className="top-header">
          <div className="top-header-left">
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              <IconMenu size={19} />
            </button>

            <div className="header-breadcrumb">
              <span className="header-page-title">{currentTitle}</span>
              <span className="role-pill">{user?.role}</span>
            </div>
          </div>

          <div className="top-nav-actions">
            <ThemeToggle />
            <NotificationBell />
            <span className="nav-user-name">{user?.name}</span>
            <button
              type="button"
              className="nav-logout-btn"
              onClick={handleLogout}
              disabled={isLoggingOut}
            >
              <IconLogout size={15} />
              <span>{isLoggingOut ? 'Signing out...' : 'Log out'}</span>
            </button>
          </div>
        </header>

        <main className="page-shell">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default AppLayout;
