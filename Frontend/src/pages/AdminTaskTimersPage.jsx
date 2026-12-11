import { useCallback, useEffect, useState } from 'react';
import RealtimeStatusBadge from '../components/RealtimeStatusBadge';
import { useAdminMonitoringSocket } from '../hooks/useAdminMonitoringSocket';
import {
  getAllTaskTimersRequest,
  getEmployeesRequest,
  getTasksRequest,
} from '../services/api';

const PAUSE_REASON_LABELS = {
  manual: 'Manual pause',
  inactivity: 'Inactivity auto-pause',
  break: 'On break',
  work_session_ended: 'Work session ended',
};

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function getTimerStatusClass(status) {
  if (status === 'active') return 'status-pill status-pill-active';
  if (status === 'paused') return 'status-pill status-pill-paused';
  return 'status-pill status-pill-idle';
}

function AdminTaskTimersPage() {
  const [taskTimers, setTaskTimers] = useState([]);
  const [summary, setSummary] = useState({
    totalRecords: 0,
    totalElapsedSeconds: 0,
  });
  const [employees, setEmployees] = useState([]);
  const [tasks, setTasks] = useState([]);

  const [employeeId, setEmployeeId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [filterDate, setFilterDate] = useState('');

  const [tickOffset, setTickOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const handleSocketStatusUpdated = useCallback((payload) => {
    const timerEvents = [
      'task_timer_started',
      'task_timer_paused',
      'task_timer_resumed',
      'task_timer_stopped',
      'inactivity_paused',
      'break_started',
      'work_session_ended',
    ];
    if (timerEvents.includes(payload?.eventType)) {
      setRefreshTick((prev) => prev + 1);
    }
  }, []);

  const handleReconnectRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1);
  }, []);

  const { connectionStatus } = useAdminMonitoringSocket({
    onStatusUpdated: handleSocketStatusUpdated,
    onReconnectRefresh: handleReconnectRefresh,
  });

  useEffect(() => {
    let ignore = false;

    async function loadFilterOptions() {
      try {
        const [empRes, tasksRes] = await Promise.all([
          getEmployeesRequest(),
          getTasksRequest(),
        ]);
        if (ignore) return;
        setEmployees(empRes.data?.employees ?? []);
        setTasks(tasksRes.data?.tasks ?? []);
      } catch {
        // Fetch errors are reported by the primary task timers endpoint.
      }
    }

    loadFilterOptions();
    return () => {
      ignore = true;
    };
  }, []);

  const buildParams = useCallback(() => {
    const params = {};
    if (employeeId) params.employeeId = employeeId;
    if (taskId) params.taskId = taskId;
    if (statusFilter && statusFilter !== 'all') params.status = statusFilter;
    if (filterDate) params.date = filterDate;
    return params;
  }, [employeeId, filterDate, statusFilter, taskId]);

  useEffect(() => {
    let ignore = false;

    async function fetchTaskTimers() {
      try {
        const res = await getAllTaskTimersRequest(buildParams());
        if (ignore) return;
        setTaskTimers(res.data?.taskTimers ?? []);
        setSummary(
          res.data?.summary ?? {
            totalRecords: 0,
            totalElapsedSeconds: 0,
          }
        );
        setTickOffset(0);
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load task timer sessions.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    fetchTaskTimers();
    return () => {
      ignore = true;
    };
  }, [buildParams, refreshTick]);

  const activeCount = taskTimers.filter((t) => t.status === 'active').length;
  const pausedCount = taskTimers.filter((t) => t.status === 'paused').length;
  const completedCount = taskTimers.filter((t) => t.status === 'completed').length;

  useEffect(() => {
    if (activeCount === 0) {
      return undefined;
    }

    const tickId = setInterval(() => {
      setTickOffset((prev) => prev + 1);
    }, 1000);

    return () => {
      clearInterval(tickId);
    };
  }, [activeCount]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  };

  const handleResetFilters = () => {
    setEmployeeId('');
    setTaskId('');
    setStatusFilter('all');
    setFilterDate('');
    setError('');
  };

  const hasActiveFilters = Boolean(employeeId || taskId || statusFilter !== 'all' || filterDate);
  const liveTotalSeconds = (summary.totalElapsedSeconds || 0) + activeCount * tickOffset;

  return (
    <section className="panel-card" aria-labelledby="admin-task-timers-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Admin Monitoring</span>
          <h1 id="admin-task-timers-heading" className="auth-title">
            Task Timer Monitoring
          </h1>
          <p className="auth-subtitle">
            Monitor employee task timer sessions, live status, pause reasons, and tracked durations.
          </p>
        </div>

        <div className="table-actions">
          <RealtimeStatusBadge status={connectionStatus} />
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={handleRefresh}
            disabled={isLoading || isRefreshing}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="auth-alert" role="alert">
          {error}
        </div>
      )}

      <div className="dashboard-summary-grid">
        <div className="summary-stat-card">
          <span>Matching Sessions</span>
          <strong>{summary.totalRecords ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Active Timers</span>
          <strong>{activeCount}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Paused Timers</span>
          <strong>{pausedCount}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Completed Timers</span>
          <strong>{completedCount}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Total Tracked Duration</span>
          <strong>{formatDuration(liveTotalSeconds)}</strong>
        </div>
      </div>

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter task timers by employee"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
        >
          <option value="">All employees</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name} ({emp.email})
            </option>
          ))}
        </select>

        <select
          className="toolbar-select"
          aria-label="Filter task timers by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
        </select>

        <select
          className="toolbar-select"
          aria-label="Filter task timers by task"
          value={taskId}
          onChange={(e) => setTaskId(e.target.value)}
        >
          <option value="">All tasks</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              {task.title}
            </option>
          ))}
        </select>

        <label className="date-filter-field">
          <span>Date</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter task timers by date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
          />
        </label>

        {hasActiveFilters && (
          <button type="button" className="table-btn" onClick={handleResetFilters}>
            Clear Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="empty-state">Loading employee task timers...</p>
      ) : taskTimers.length === 0 ? (
        <p className="empty-state">No task timer sessions found for the selected filters.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Task</th>
                <th>Date</th>
                <th>Status</th>
                <th>Pause Reason</th>
                <th>Started</th>
                <th>Ended</th>
                <th>Tracked Duration</th>
              </tr>
            </thead>
            <tbody>
              {taskTimers.map((timer) => {
                const displayElapsed =
                  timer.status === 'active'
                    ? (timer.elapsedSeconds || 0) + tickOffset
                    : timer.elapsedSeconds || 0;

                return (
                  <tr key={timer.id}>
                    <td>
                      <div className="task-cell-title">{timer.employee?.name || 'Employee'}</div>
                      {timer.employee?.email && (
                        <div className="task-cell-desc">
                          {timer.employee.email}
                          {timer.employee.department ? ` · ${timer.employee.department}` : ''}
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="task-cell-title">{timer.task?.title || 'Task'}</div>
                      {timer.task?.priority && (
                        <div className="task-cell-desc">
                          {timer.task.priority} priority &middot; {timer.task.status}
                        </div>
                      )}
                    </td>
                    <td>{timer.date || '—'}</td>
                    <td>
                      <span className={getTimerStatusClass(timer.status)}>{timer.status}</span>
                    </td>
                    <td>
                      {timer.pauseReason
                        ? PAUSE_REASON_LABELS[timer.pauseReason] || timer.pauseReason
                        : '—'}
                    </td>
                    <td>{formatDateTime(timer.startedAt)}</td>
                    <td>{timer.endedAt ? formatDateTime(timer.endedAt) : timer.status === 'completed' ? '—' : 'Open'}</td>
                    <td>{formatDuration(displayElapsed)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default AdminTaskTimersPage;
