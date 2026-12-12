import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IconCalendar,
  IconCheckSquare,
  IconClock,
  IconCoffee,
  IconSun,
  IconUserCheck,
  IconUsers,
} from '../components/AppIcons';
import RealtimeStatusBadge from '../components/RealtimeStatusBadge';
import { StackedBreakdownCard } from '../components/VisualCharts';
import { useAuth } from '../context/AuthContext';
import { useAdminMonitoringSocket } from '../hooks/useAdminMonitoringSocket';
import {
  getDashboardSummaryReportRequest,
  getLiveStatusReportRequest,
} from '../services/api';

function getTodayString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDuration(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined) return '—';
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function AdminPage() {
  const { user } = useAuth();
  const today = getTodayString();

  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [summary, setSummary] = useState(null);
  const [liveEmployees, setLiveEmployees] = useState([]);
  const [liveStatusFilter, setLiveStatusFilter] = useState('all');
  const [rangeInfo, setRangeInfo] = useState({ startDate: today, endDate: today, isSingleDate: true });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRefresh = useCallback(() => {
    setIsLoading(true);
    setRefreshTick((prev) => prev + 1);
  }, []);

  const handleSocketSnapshot = useCallback((payload) => {
    if (Array.isArray(payload?.employees)) {
      setLiveEmployees(payload.employees);
    }
  }, []);

  const handleSocketStatusUpdated = useCallback((payload) => {
    const updated = payload?.employeeStatus;
    if (updated?.employee?.id) {
      setLiveEmployees((prev) => {
        const exists = prev.some((item) => item.employee?.id === updated.employee.id);
        if (!exists) {
          return [...prev, updated];
        }
        return prev.map((item) =>
          item.employee?.id === updated.employee.id ? updated : item
        );
      });
    }
    setRefreshTick((prev) => prev + 1);
  }, []);

  const handleReconnectRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1);
  }, []);

  const { connectionStatus } = useAdminMonitoringSocket({
    onSnapshot: handleSocketSnapshot,
    onStatusUpdated: handleSocketStatusUpdated,
    onReconnectRefresh: handleReconnectRefresh,
  });

  useEffect(() => {
    let ignore = false;

    async function fetchSummary() {
      try {
        const params = {};
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;

        const [res, liveRes] = await Promise.all([
          getDashboardSummaryReportRequest(params),
          getLiveStatusReportRequest(),
        ]);
        if (ignore) return;
        setSummary(res.data?.summary || null);
        if (res.data?.range) {
          setRangeInfo(res.data.range);
        }
        if (Array.isArray(liveRes.data?.employees)) {
          setLiveEmployees(liveRes.data.employees);
        }
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load dashboard summary.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchSummary();
    return () => {
      ignore = true;
    };
  }, [startDate, endDate, refreshTick]);

  return (
    <section className="panel-card" aria-labelledby="admin-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Admin Dashboard</span>
          <h1 id="admin-heading" className="auth-title">
            Welcome, {user?.name}
          </h1>
          <p className="auth-subtitle">
            Live workforce overview for{' '}
            {rangeInfo.startDate === rangeInfo.endDate
              ? rangeInfo.startDate
              : `${rangeInfo.startDate || '...'} to ${rangeInfo.endDate || '...'}`}
            .
          </p>
        </div>

        <div className="table-actions">
          <RealtimeStatusBadge status={connectionStatus} />
          <Link to="/admin/employees" className="table-btn link-btn">
            Employees
          </Link>
          <Link to="/admin/tasks" className="table-btn link-btn">
            Tasks
          </Link>
          <Link to="/admin/reports" className="primary-btn compact-btn link-btn">
            Open Reports
          </Link>
        </div>
      </div>

      <div className="toolbar">
        <label className="date-filter-field">
          <span>From</span>
          <input
            type="date"
            className="toolbar-date"
            value={startDate}
            onChange={(e) => {
              setIsLoading(true);
              setStartDate(e.target.value);
            }}
          />
        </label>

        <label className="date-filter-field">
          <span>To</span>
          <input
            type="date"
            className="toolbar-date"
            value={endDate}
            onChange={(e) => {
              setIsLoading(true);
              setEndDate(e.target.value);
            }}
          />
        </label>

        <button
          type="button"
          className="table-btn"
          onClick={() => {
            setIsLoading(true);
            setStartDate(today);
            setEndDate(today);
          }}
        >
          Today
        </button>

        <button type="button" className="table-btn" onClick={handleRefresh} disabled={isLoading}>
          {isLoading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="auth-alert" role="alert">
          {error}
        </div>
      )}

      {summary?.isHoliday && summary?.holidayNames?.length > 0 && (
        <div className="report-note" role="status">
          <strong>Holiday in selected range:</strong> {summary.holidayNames.join(', ')}
        </div>
      )}

      {isLoading && !summary ? (
        <p className="empty-state">Loading dashboard summary...</p>
      ) : summary ? (
        <>
          <div className="dashboard-summary-grid">
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Total Employees</span>
                <span className="stat-icon-badge">
                  <IconUsers size={15} />
                </span>
              </div>
              <strong>{summary.totalEmployees}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Active Employees</span>
                <span className="stat-icon-badge stat-icon-success">
                  <IconUserCheck size={15} />
                </span>
              </div>
              <strong>{summary.activeEmployees}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Present Employees</span>
                <span className="stat-icon-badge stat-icon-success">
                  <IconUserCheck size={15} />
                </span>
              </div>
              <strong>{summary.presentEmployees}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Absent Employees</span>
                <span className="stat-icon-badge stat-icon-danger">
                  <IconUsers size={15} />
                </span>
              </div>
              <strong>
                {summary.absentEmployees === null ? 'Single-day only' : summary.absentEmployees}
              </strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Approved Leave</span>
                <span className="stat-icon-badge stat-icon-warning">
                  <IconCalendar size={15} />
                </span>
              </div>
              <strong>{summary.onApprovedLeaveEmployees}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Holidays</span>
                <span className="stat-icon-badge stat-icon-info">
                  <IconSun size={15} />
                </span>
              </div>
              <strong>{summary.holidayCount ?? 0}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Currently Working</span>
                <span className="stat-icon-badge stat-icon-success">
                  <IconClock size={15} />
                </span>
              </div>
              <strong>{summary.employeesCurrentlyWorking}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Net Work Duration</span>
                <span className="stat-icon-badge stat-icon-success">
                  <IconClock size={15} />
                </span>
              </div>
              <strong>{formatDuration(summary.totalWorkDurationSeconds)}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Break Duration</span>
                <span className="stat-icon-badge stat-icon-info">
                  <IconCoffee size={15} />
                </span>
              </div>
              <strong>{formatDuration(summary.totalBreakDurationSeconds)}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Inactivity Duration</span>
                <span className="stat-icon-badge stat-icon-warning">
                  <IconClock size={15} />
                </span>
              </div>
              <strong>{formatDuration(summary.totalInactivityDurationSeconds)}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Pending Leaves</span>
                <span className="stat-icon-badge stat-icon-warning">
                  <IconCalendar size={15} />
                </span>
              </div>
              <strong>{summary.pendingLeaveRequests}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Tasks Pending</span>
                <span className="stat-icon-badge">
                  <IconCheckSquare size={15} />
                </span>
              </div>
              <strong>{summary.tasksPending ?? summary.tasksAssigned ?? 0}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Tasks In Progress</span>
                <span className="stat-icon-badge stat-icon-info">
                  <IconCheckSquare size={15} />
                </span>
              </div>
              <strong>{summary.tasksInProgress}</strong>
            </div>
            <div className="summary-stat-card">
              <div className="stat-card-top">
                <span>Tasks Completed</span>
                <span className="stat-icon-badge stat-icon-success">
                  <IconCheckSquare size={15} />
                </span>
              </div>
              <strong>{summary.tasksCompleted}</strong>
            </div>
          </div>

          <div className="analytics-grid">
            <StackedBreakdownCard
              title="Workforce Attendance Breakdown"
              segments={[
                {
                  label: 'Present',
                  value: summary.presentEmployees || 0,
                  colorClass: 'bar-fill-success',
                },
                {
                  label: 'On Leave',
                  value: summary.onApprovedLeaveEmployees || 0,
                  colorClass: 'bar-fill-warning',
                },
                ...(typeof summary.absentEmployees === 'number'
                  ? [
                      {
                        label: 'Absent',
                        value: summary.absentEmployees,
                        colorClass: 'bar-fill-danger',
                      },
                    ]
                  : []),
              ]}
            />

            <StackedBreakdownCard
              title="Recorded Time Distribution"
              segments={[
                {
                  label: 'Net Work',
                  value: summary.totalWorkDurationSeconds || 0,
                  displayValue: formatDuration(summary.totalWorkDurationSeconds || 0),
                  colorClass: 'bar-fill-success',
                },
                {
                  label: 'Breaks',
                  value: summary.totalBreakDurationSeconds || 0,
                  displayValue: formatDuration(summary.totalBreakDurationSeconds || 0),
                  colorClass: 'bar-fill-info',
                },
                {
                  label: 'Inactivity',
                  value: summary.totalInactivityDurationSeconds || 0,
                  displayValue: formatDuration(summary.totalInactivityDurationSeconds || 0),
                  colorClass: 'bar-fill-warning',
                },
              ]}
            />

            <StackedBreakdownCard
              title="Task Pipeline Status"
              segments={[
                {
                  label: 'Pending',
                  value: summary.tasksPending ?? summary.tasksAssigned ?? 0,
                  colorClass: 'bar-fill-warning',
                },
                {
                  label: 'In Progress',
                  value: summary.tasksInProgress || 0,
                  colorClass: 'bar-fill-accent',
                },
                {
                  label: 'Completed',
                  value: summary.tasksCompleted || 0,
                  colorClass: 'bar-fill-success',
                },
              ]}
            />
          </div>
        </>
      ) : (
        <p className="empty-state">No summary data available.</p>
      )}

      <div className="report-subblock">
        <div className="panel-header">
          <div>
            <h2 className="report-subheading">Live Employee Status</h2>
            <p className="auth-subtitle">
              Real-time activity across work sessions, breaks, inactivity pauses, and task timers.
            </p>
          </div>
          <select
            className="toolbar-select"
            aria-label="Filter live employees by status"
            value={liveStatusFilter}
            onChange={(e) => setLiveStatusFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="working">Working</option>
            <option value="paused_inactivity">Paused due to inactivity</option>
            <option value="on_break">On break</option>
            <option value="completed">Work session completed</option>
            <option value="no_session">No active session</option>
          </select>
        </div>

        {liveEmployees.length === 0 ? (
          <p className="empty-state">No employees found for live monitoring.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Current Status</th>
                  <th>Active Break / Detail</th>
                  <th>Active Task Timer</th>
                </tr>
              </thead>
              <tbody>
                {liveEmployees
                  .filter(
                    (entry) =>
                      liveStatusFilter === 'all' || entry.statusCode === liveStatusFilter
                  )
                  .map((entry) => (
                    <tr key={entry.employee.id}>
                      <td>
                        <div className="task-cell-title">{entry.employee.name}</div>
                        <div className="task-cell-desc">
                          {entry.employee.email}
                          {entry.employee.department ? ` · ${entry.employee.department}` : ''}
                        </div>
                      </td>
                      <td>
                        <span className={`status-pill emp-live-${entry.statusCode}`}>
                          {entry.statusLabel}
                        </span>
                      </td>
                      <td>
                        {entry.statusCode === 'on_break' && entry.activeBreak
                          ? `${entry.activeBreak.breakTypeName} (started ${new Date(
                              entry.activeBreak.startTime
                            ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
                          : entry.statusCode === 'completed' && entry.lastCompletedSession?.endTime
                            ? `Ended at ${new Date(
                                entry.lastCompletedSession.endTime
                              ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                            : entry.activeWorkSession?.startTime
                              ? `Started ${new Date(
                                  entry.activeWorkSession.startTime
                                ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                              : '—'}
                      </td>
                      <td>
                        {entry.activeTaskTimer ? (
                          <div>
                            <div className="task-cell-title">
                              {entry.activeTaskTimer.task?.title || 'Task'}
                            </div>
                            <div className="task-cell-desc">
                              {entry.activeTaskTimer.status}
                              {entry.activeTaskTimer.pauseReason
                                ? ` (${entry.activeTaskTimer.pauseReason})`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default AdminPage;
