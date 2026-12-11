import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import ProtectedRoute, { getRoleHomePath } from './components/ProtectedRoute';
import { useAuth } from './context/AuthContext';
import AdminBreakTypesPage from './pages/AdminBreakTypesPage';
import AdminHolidaysPage from './pages/AdminHolidaysPage';
import AdminLeavesPage from './pages/AdminLeavesPage';
import AdminPage from './pages/AdminPage';
import AdminReportsPage from './pages/AdminReportsPage';
import AdminTasksPage from './pages/AdminTasksPage';
import AdminTaskTimersPage from './pages/AdminTaskTimersPage';
import AdminWorkLogsPage from './pages/AdminWorkLogsPage';
import EmployeeAttendancePage from './pages/EmployeeAttendancePage';
import EmployeeBreaksPage from './pages/EmployeeBreaksPage';
import EmployeeLeavesPage from './pages/EmployeeLeavesPage';
import EmployeePage from './pages/EmployeePage';
import EmployeesPage from './pages/EmployeesPage';
import EmployeeTasksPage from './pages/EmployeeTasksPage';
import EmployeeTaskTimerPage from './pages/EmployeeTaskTimerPage';
import EmployeeWorkLogsPage from './pages/EmployeeWorkLogsPage';
import LoginPage from './pages/LoginPage';
import NotificationsPage from './pages/NotificationsPage';
import UnauthorizedPage from './pages/UnauthorizedPage';
import './App.css';

function SessionLoadingScreen() {
  return (
    <main className="auth-shell">
      <section className="session-card">
        <p className="auth-subtitle">Checking active session...</p>
      </section>
    </main>
  );
}

function PublicLoginRoute() {
  const { user, isAuthenticated, isCheckingAuth } = useAuth();

  if (isCheckingAuth) {
    return <SessionLoadingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to={getRoleHomePath(user?.role)} replace />;
  }

  return <LoginPage />;
}

function RootRedirect() {
  const { user, isAuthenticated, isCheckingAuth } = useAuth();

  if (isCheckingAuth) {
    return <SessionLoadingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to={getRoleHomePath(user?.role)} replace />;
  }

  return <Navigate to="/login" replace />;
}

function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicLoginRoute />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/employees"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <EmployeesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/break-types"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminBreakTypesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/tasks"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminTasksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/leaves"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminLeavesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/holidays"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminHolidaysPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/reports"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/work-logs"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminWorkLogsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/task-timers"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminTaskTimersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee/attendance"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeeAttendancePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee/breaks"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeeBreaksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee/leaves"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeeLeavesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee/tasks"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeeTasksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee/task-timer"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeeTaskTimerPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/employee/work-logs"
            element={
              <ProtectedRoute allowedRoles={['employee']}>
                <EmployeeWorkLogsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/unauthorized" element={<UnauthorizedPage />} />
        </Route>
      </Route>

      <Route path="/" element={<RootRedirect />} />
      <Route path="*" element={<RootRedirect />} />
    </Routes>
  );
}

export default App;
