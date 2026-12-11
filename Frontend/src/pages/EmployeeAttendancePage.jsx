import { useCallback, useEffect, useState } from 'react';
import { getMyAttendanceRequest } from '../services/api';

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultStartIsoDate() {
  const d = new Date();
  d.setDate(d.getDate() - 13);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function formatTimeDisplay(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function getAttendanceBadgeClass(record) {
  if (!record) return 'status-pill status-pill-idle';
  if (record.attendanceStatus === 'holiday') return 'status-pill attendance-holiday';
  if (record.attendanceStatus === 'absent') return 'status-pill attendance-absent';
  if (record.attendanceStatus === 'on_leave' || (record.attendanceStatus === 'present' && record.leaveType)) {
    return 'status-pill attendance-on_leave';
  }
  if (record.attendanceStatus === 'present') return 'status-pill attendance-present';
  return 'status-pill status-pill-idle';
}

function EmployeeAttendancePage() {
  const [startDate, setStartDate] = useState(getDefaultStartIsoDate);
  const [endDate, setEndDate] = useState(getTodayIsoDate);
  const [statusFilter, setStatusFilter] = useState('all');

  const [attendanceData, setAttendanceData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const buildParams = useCallback(() => {
    const params = {};
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (statusFilter !== 'all') params.status = statusFilter;
    return params;
  }, [endDate, startDate, statusFilter]);

  useEffect(() => {
    let ignore = false;

    async function fetchAttendance() {
      if (startDate && endDate && startDate > endDate) {
        if (!ignore) {
          setError('Start date cannot be after end date.');
          setIsLoading(false);
          setIsRefreshing(false);
        }
        return;
      }

      try {
        const res = await getMyAttendanceRequest(buildParams());
        if (ignore) return;
        setAttendanceData(res.data || null);
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load attendance history.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    fetchAttendance();
    return () => {
      ignore = true;
    };
  }, [buildParams, endDate, startDate, refreshTick]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  };

  const todayStatus = attendanceData?.todayAttendance;
  const records = attendanceData?.records || [];
  const summary = attendanceData?.summary || {};

  return (
    <section className="panel-card" aria-labelledby="emp-attendance-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">My Attendance</span>
          <h1 id="emp-attendance-heading" className="auth-title">
            Attendance &amp; History
          </h1>
          <p className="auth-subtitle">
            View your daily attendance status across Present, Absent, Full-Day Leave, Half-Day
            Leave, and Company Holidays.
          </p>
        </div>

        <button
          type="button"
          className="secondary-btn compact-btn"
          onClick={handleRefresh}
          disabled={isLoading || isRefreshing}
        >
          {isRefreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="auth-alert" role="alert">
          {error}
        </div>
      )}

      {todayStatus && (
        <div className="session-status-box">
          <div className="session-status-top">
            <span className="session-status-label">Today&apos;s Attendance ({todayStatus.date})</span>
            <span className={getAttendanceBadgeClass(todayStatus)}>
              {todayStatus.attendanceLabel}
            </span>
          </div>
        </div>
      )}

      <div className="dashboard-summary-grid">
        <div className="summary-stat-card">
          <span>Present Entries</span>
          <strong>{summary.presentCount ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Absent Days</span>
          <strong>{summary.absentCount ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Full-Day Leaves</span>
          <strong>{summary.fullDayLeaveCount ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Half-Day Leaves</span>
          <strong>{summary.halfDayLeaveCount ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Holidays</span>
          <strong>{summary.holidayCount ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Net Work Time</span>
          <strong>{formatDuration(summary.totalWorkDurationSeconds)}</strong>
        </div>
      </div>

      <div className="toolbar">
        <label className="date-filter-field">
          <span>From</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter my attendance from date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </label>

        <label className="date-filter-field">
          <span>To</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter my attendance to date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </label>

        <select
          className="toolbar-select"
          aria-label="Filter my attendance by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="present">Present</option>
          <option value="absent">Absent</option>
          <option value="full-day">Full-Day Leave</option>
          <option value="half-day">Half-Day Leave</option>
          <option value="holiday">Holiday</option>
        </select>

        <button
          type="button"
          className="table-btn"
          onClick={() => {
            setStartDate(getDefaultStartIsoDate());
            setEndDate(getTodayIsoDate());
            setStatusFilter('all');
            setError('');
          }}
        >
          Last 14 Days
        </button>
      </div>

      {isLoading ? (
        <p className="empty-state">Loading your attendance history...</p>
      ) : records.length === 0 ? (
        <p className="empty-state">No attendance records match the selected filters.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Status</th>
                <th>Detail</th>
                <th>Login Time</th>
                <th>Logout Time</th>
                <th>Break Duration</th>
                <th>Net Work</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.recordId}>
                  <td>{rec.date}</td>
                  <td>
                    <span className={getAttendanceBadgeClass(rec)}>{rec.attendanceLabel}</span>
                  </td>
                  <td>{rec.holidayName || rec.sessionStatus || '—'}</td>
                  <td>{formatTimeDisplay(rec.loginTime)}</td>
                  <td>{formatTimeDisplay(rec.logoutTime)}</td>
                  <td>{formatDuration(rec.breakDurationSeconds)}</td>
                  <td>{formatDuration(rec.workDurationSeconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default EmployeeAttendancePage;
