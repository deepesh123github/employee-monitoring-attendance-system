import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import EmployeeBreakPanel from '../components/EmployeeBreakPanel';
import { useAuth } from '../context/AuthContext';
import { useEmployeeSession } from '../hooks/useEmployeeSession';
import { getMyAttendanceRequest } from '../services/api';

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function getInitials(name = '') {
  const parts = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'E';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function EmployeePage() {
  const { user } = useAuth();
  const {
    sessionState,
    liveWorkSeconds,
    configuredThresholdMs,
    isLoadingSession,
    isSubmitting,
    error,
    startSession,
    endSession,
  } = useEmployeeSession();

  const activeSession = sessionState.activeSession;
  const isSessionOpen = Boolean(activeSession);
  const isPaused = activeSession?.status === 'paused';
  const isOnBreak = sessionState.onBreak;

  const [todayAttendanceLabel, setTodayAttendanceLabel] = useState('Checking...');

  useEffect(() => {
    let ignore = false;

    async function loadTodayAttendance() {
      try {
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(now.getDate()).padStart(2, '0')}`;
        const res = await getMyAttendanceRequest({ startDate: todayStr, endDate: todayStr });
        if (!ignore) {
          setTodayAttendanceLabel(
            res.data?.todayAttendance?.attendanceLabel || 'No session recorded today'
          );
        }
      } catch {
        if (!ignore) {
          setTodayAttendanceLabel('Unavailable');
        }
      }
    }

    loadTodayAttendance();
    return () => {
      ignore = true;
    };
  }, [isSessionOpen, activeSession?.status]);

  const statusMeta = !isSessionOpen
    ? { label: 'No active work session', className: 'status-pill-idle' }
    : isOnBreak
      ? {
          label: `On break (${sessionState.activeBreak?.breakTypeName || 'Break'})`,
          className: 'status-pill-paused',
        }
      : isPaused
        ? { label: 'Paused due to inactivity', className: 'status-pill-paused' }
        : { label: 'Work session active', className: 'status-pill-active' };

  return (
    <section className="panel-card" aria-labelledby="employee-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Employee Workspace</span>
          <h1 id="employee-heading" className="auth-title">
            Welcome back, {user?.name}
          </h1>
          <p className="auth-subtitle">
            Work session starts on login, automatically pauses after{' '}
            {Math.round(configuredThresholdMs / 60000)} minutes of inactivity, and closes safely on
            logout.
          </p>
        </div>

        <div className="table-actions">
          <Link to="/employee/tasks" className="table-btn link-btn">
            My Tasks
          </Link>
          <Link to="/employee/work-logs" className="primary-btn compact-btn link-btn">
            Log Daily Work
          </Link>
        </div>
      </div>

      {sessionState.recoveredSessions?.length > 0 && (
        <div className="report-note" role="status">
          Recovered {sessionState.recoveredSessions.length} incomplete work session(s) from a
          previous day at your last recorded activity timestamp.
        </div>
      )}

      {error && (
        <div className="auth-alert" role="alert">
          {error}
        </div>
      )}

      <div className="employee-hero-grid">
        <div className="session-status-box">
          <div className="session-status-top">
            <span className="session-status-label">Live Work Session Timer</span>
            <span className={`status-pill ${statusMeta.className}`}>{statusMeta.label}</span>
          </div>

          <div className="session-timer-readout" aria-live="polite">
            {isLoadingSession ? '--:--:--' : formatDuration(liveWorkSeconds)}
          </div>

          <div className="session-metrics-grid">
            <div className="metric-item">
              <span>Today Net Work</span>
              <strong>{formatDuration(sessionState.todaySummary.totalDurationSeconds)}</strong>
            </div>
            <div className="metric-item">
              <span>Inactivity</span>
              <strong>{formatDuration(sessionState.todaySummary.totalInactivitySeconds)}</strong>
            </div>
            <div className="metric-item">
              <span>Breaks</span>
              <strong>{formatDuration(sessionState.todaySummary.totalBreakSeconds)}</strong>
            </div>
          </div>

          <div className="session-action-row">
            {!isSessionOpen ? (
              <button
                type="button"
                className="primary-btn"
                onClick={startSession}
                disabled={isLoadingSession || isSubmitting}
              >
                {isSubmitting ? 'Starting...' : 'Start Work Session'}
              </button>
            ) : (
              <button
                type="button"
                className="secondary-btn"
                onClick={endSession}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Ending...' : 'End Work Session'}
              </button>
            )}
          </div>
        </div>

        <div className="profile-card">
          <div className="profile-card-header">
            <div className="profile-avatar-lg" aria-hidden="true">
              {getInitials(user?.name)}
            </div>
            <div>
              <h2 className="task-item-title">{user?.name}</h2>
              <p className="auth-subtitle">
                {user?.department ? `${user.department} · ` : ''}
                {user?.role}
              </p>
            </div>
          </div>

          <div className="session-details">
            <div className="session-row">
              <span>Email</span>
              <span>{user?.email}</span>
            </div>
            <div className="session-row">
              <span>Today&apos;s Attendance</span>
              <span>{todayAttendanceLabel}</span>
            </div>
            <div className="session-row">
              <span>Today Sessions</span>
              <span>{sessionState.todaySummary.totalSessions ?? 0}</span>
            </div>
          </div>

          <div className="quick-nav-row">
            <Link to="/employee/attendance" className="secondary-btn quick-nav-btn">
              Attendance History
            </Link>
            <Link to="/employee/breaks" className="secondary-btn quick-nav-btn">
              Break History
            </Link>
            <Link to="/employee/leaves" className="secondary-btn quick-nav-btn">
              Leave Requests
            </Link>
            <Link to="/employee/tasks" className="secondary-btn quick-nav-btn">
              View My Tasks
            </Link>
            <Link to="/employee/task-timer" className="secondary-btn quick-nav-btn">
              Task Timer
            </Link>
            <Link to="/employee/work-logs" className="secondary-btn quick-nav-btn">
              Daily Work Logs
            </Link>
          </div>
        </div>
      </div>

      <EmployeeBreakPanel showHistoryLink />
    </section>
  );
}

export default EmployeePage;
