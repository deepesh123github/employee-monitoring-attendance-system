import { useCallback, useEffect, useState } from 'react';
import RealtimeStatusBadge from '../components/RealtimeStatusBadge';
import { useAdminMonitoringSocket } from '../hooks/useAdminMonitoringSocket';
import {
  getAllWorkLogsRequest,
  getEmployeesRequest,
  getTasksRequest,
} from '../services/api';

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = String(Math.floor(safe / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const seconds = String(safe % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function formatMinutesLabel(durationSeconds, durationMinutes) {
  if (typeof durationMinutes === 'number' && !Number.isNaN(durationMinutes)) {
    return `${durationMinutes} min`;
  }
  const mins = Math.round(((Number(durationSeconds) || 0) / 60) * 100) / 100;
  return `${mins} min`;
}

function formatTimeDisplay(isoString) {
  if (!isoString) return '—';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatCompletionStatusLabel(status) {
  if (status === 'pending') return 'Pending';
  if (status === 'in-progress') return 'In Progress';
  if (status === 'completed') return 'Completed';
  return status || 'Completed';
}

function AdminWorkLogsPage() {
  const [workLogs, setWorkLogs] = useState([]);
  const [summary, setSummary] = useState({
    totalLogs: 0,
    totalDurationSeconds: 0,
    totalDurationMinutes: 0,
  });
  const [employees, setEmployees] = useState([]);
  const [tasks, setTasks] = useState([]);

  const [employeeId, setEmployeeId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const handleSocketStatusUpdated = useCallback((payload) => {
    if (payload?.eventType === 'work_log_created' || payload?.eventType === 'work_log_updated') {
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
        // Authorization or fetch errors are surfaced by the main work logs query.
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
    if (filterDate) {
      params.date = filterDate;
    } else {
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
    }
    return params;
  }, [employeeId, endDate, filterDate, startDate, taskId]);

  useEffect(() => {
    let ignore = false;

    async function fetchWorkLogs() {
      const params = buildParams();
      if (params.startDate && params.endDate && params.startDate > params.endDate) {
        if (!ignore) {
          setError('Start date cannot be after end date.');
          setIsLoading(false);
          setIsRefreshing(false);
        }
        return;
      }

      try {
        const res = await getAllWorkLogsRequest(params);
        if (ignore) return;
        setWorkLogs(res.data?.workLogs ?? []);
        setSummary(
          res.data?.summary ?? {
            totalLogs: 0,
            totalDurationSeconds: 0,
            totalDurationMinutes: 0,
          }
        );
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load employee work logs.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    fetchWorkLogs();
    return () => {
      ignore = true;
    };
  }, [buildParams, refreshTick]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  };

  const handleSingleDateChange = (value) => {
    setFilterDate(value);
    if (value) {
      setStartDate('');
      setEndDate('');
    }
  };

  const handleRangeChange = (field, value) => {
    setFilterDate('');
    if (field === 'start') {
      setStartDate(value);
    } else {
      setEndDate(value);
    }
  };

  const handleResetFilters = () => {
    setEmployeeId('');
    setTaskId('');
    setFilterDate('');
    setStartDate('');
    setEndDate('');
    setError('');
  };

  const hasActiveFilters = Boolean(employeeId || taskId || filterDate || startDate || endDate);

  return (
    <section className="panel-card" aria-labelledby="admin-work-logs-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Admin Monitoring</span>
          <h1 id="admin-work-logs-heading" className="auth-title">
            Employee Work Logs
          </h1>
          <p className="auth-subtitle">
            Review daily work logs submitted by employees across dates, tasks, and employees.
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
          <span>Matching Work Logs</span>
          <strong>{summary.totalLogs ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Total Logged Work Duration</span>
          <strong>{formatDuration(summary.totalDurationSeconds)}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Total Logged Minutes</span>
          <strong>{summary.totalDurationMinutes ?? 0} min</strong>
        </div>
      </div>

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter work logs by employee"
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
          aria-label="Filter work logs by task"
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
            aria-label="Filter work logs by single date"
            value={filterDate}
            onChange={(e) => handleSingleDateChange(e.target.value)}
          />
        </label>

        <label className="date-filter-field">
          <span>From</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter work logs from date"
            value={startDate}
            onChange={(e) => handleRangeChange('start', e.target.value)}
          />
        </label>

        <label className="date-filter-field">
          <span>To</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter work logs to date"
            value={endDate}
            onChange={(e) => handleRangeChange('end', e.target.value)}
          />
        </label>

        {hasActiveFilters && (
          <button type="button" className="table-btn" onClick={handleResetFilters}>
            Clear Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="empty-state">Loading employee work logs...</p>
      ) : workLogs.length === 0 ? (
        <p className="empty-state">No employee work logs found for the selected filters.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Work Date</th>
                <th>Task Name</th>
                <th>Work Description</th>
                <th>Start Time</th>
                <th>End Time</th>
                <th>Time Spent</th>
                <th>Completion Status</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {workLogs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <div className="task-cell-title">{log.employee?.name || 'Employee'}</div>
                    {log.employee?.email && (
                      <div className="task-cell-desc">
                        {log.employee.email}
                        {log.employee.department ? ` · ${log.employee.department}` : ''}
                      </div>
                    )}
                  </td>
                  <td>{log.workDate}</td>
                  <td>{log.taskName || log.task?.title || '—'}</td>
                  <td>
                    <div className="task-cell-title">{log.workDescription}</div>
                  </td>
                  <td>{formatTimeDisplay(log.startTime)}</td>
                  <td>{formatTimeDisplay(log.endTime)}</td>
                  <td>
                    {formatDuration(log.durationSeconds)} (
                    {formatMinutesLabel(log.durationSeconds, log.durationMinutes)})
                  </td>
                  <td>
                    <span
                      className={`task-status-pill task-status-${
                        log.completionStatus || 'completed'
                      }`}
                    >
                      {formatCompletionStatusLabel(log.completionStatus)}
                    </span>
                  </td>
                  <td>{log.remarks || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default AdminWorkLogsPage;
