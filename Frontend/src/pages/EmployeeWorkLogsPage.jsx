import { useCallback, useEffect, useState } from 'react';
import {
  createWorkLogRequest,
  getMyTaskTimersRequest,
  getMyTasksRequest,
  getMyWorkLogsRequest,
  updateWorkLogRequest,
} from '../services/api';

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}`;
}

function formatMinutesLabel(durationSeconds, durationMinutes) {
  if (typeof durationMinutes === 'number' && !Number.isNaN(durationMinutes)) {
    return `${durationMinutes} min`;
  }
  const mins = Math.round(((Number(durationSeconds) || 0) / 60) * 100) / 100;
  return `${mins} min`;
}

function createInitialForm() {
  return {
    workDate: getTodayIsoDate(),
    taskId: '',
    taskName: '',
    startTime: '',
    endTime: '',
    completionStatus: 'completed',
    durationMinutes: '',
    workDescription: '',
    remarks: '',
  };
}

function toTimeInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function combineDateAndTimeToIso(workDate, hhmm) {
  if (!workDate || !hhmm) return null;
  const [year, month, day] = workDate.split('-').map(Number);
  const [hours, minutes] = hhmm.split(':').map(Number);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes)
  ) {
    return null;
  }
  const local = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (Number.isNaN(local.getTime())) return null;
  return local.toISOString();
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

function EmployeeWorkLogsPage() {
  const [workLogs, setWorkLogs] = useState([]);
  const [summary, setSummary] = useState({
    totalLogs: 0,
    totalDurationSeconds: 0,
    totalDurationMinutes: 0,
  });
  const [taskTimerSummary, setTaskTimerSummary] = useState({
    date: '',
    totalElapsedSeconds: 0,
    totalTimers: 0,
  });
  const [tasks, setTasks] = useState([]);

  const [filterDate, setFilterDate] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [filterTaskId, setFilterTaskId] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [formMode, setFormMode] = useState(null); // null | 'create' | 'edit'
  const [editingLog, setEditingLog] = useState(null);
  const [formData, setFormData] = useState(createInitialForm);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const buildFilterParams = useCallback(() => {
    const params = {};
    if (filterDate) {
      params.date = filterDate;
    } else {
      if (filterStartDate) params.startDate = filterStartDate;
      if (filterEndDate) params.endDate = filterEndDate;
    }
    if (filterTaskId) {
      params.taskId = filterTaskId;
    }
    return params;
  }, [filterDate, filterEndDate, filterStartDate, filterTaskId]);

  const loadWorkLogs = useCallback(async (paramsOverride) => {
    setIsRefreshing(true);
    setPageError('');
    try {
      const [logsRes, tasksRes, timersRes] = await Promise.all([
        getMyWorkLogsRequest(paramsOverride),
        getMyTasksRequest(),
        getMyTaskTimersRequest(),
      ]);

      setWorkLogs(logsRes.data?.workLogs || []);
      setSummary(
        logsRes.data?.summary || {
          totalLogs: 0,
          totalDurationSeconds: 0,
          totalDurationMinutes: 0,
        }
      );
      setTasks(tasksRes.data?.tasks || []);
      setTaskTimerSummary({
        date: timersRes.data?.date || '',
        totalElapsedSeconds: timersRes.data?.summary?.totalElapsedSeconds || 0,
        totalTimers: timersRes.data?.summary?.totalTimers || 0,
      });
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load work logs.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    async function fetchInitial() {
      try {
        const params = buildFilterParams();
        if (params.startDate && params.endDate && params.startDate > params.endDate) {
          if (!ignore) {
            setPageError('Start date cannot be after end date.');
            setIsLoading(false);
          }
          return;
        }

        const [logsRes, tasksRes, timersRes] = await Promise.all([
          getMyWorkLogsRequest(params),
          getMyTasksRequest(),
          getMyTaskTimersRequest(),
        ]);

        if (ignore) return;
        setWorkLogs(logsRes.data?.workLogs || []);
        setSummary(
          logsRes.data?.summary || {
            totalLogs: 0,
            totalDurationSeconds: 0,
            totalDurationMinutes: 0,
          }
        );
        setTasks(tasksRes.data?.tasks || []);
        setTaskTimerSummary({
          date: timersRes.data?.date || '',
          totalElapsedSeconds: timersRes.data?.summary?.totalElapsedSeconds || 0,
          totalTimers: timersRes.data?.summary?.totalTimers || 0,
        });
        setPageError('');
      } catch (err) {
        if (!ignore) {
          setPageError(err.response?.data?.message || 'Failed to load work logs.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchInitial();
    return () => {
      ignore = true;
    };
  }, [buildFilterParams]);

  const openCreateForm = () => {
    setFormMode('create');
    setEditingLog(null);
    setFormData(createInitialForm());
    setFormError('');
    setSuccessMessage('');
  };

  const openEditForm = (log) => {
    const minutesValue =
      typeof log.durationSeconds === 'number' && log.durationSeconds > 0
        ? String(Math.round((log.durationSeconds / 60) * 100) / 100)
        : log.durationMinutes > 0
          ? String(log.durationMinutes)
          : '';

    setFormMode('edit');
    setEditingLog(log);
    setFormData({
      workDate: log.workDate || getTodayIsoDate(),
      taskId: log.task?.id || '',
      taskName: log.taskName || log.task?.title || '',
      startTime: toTimeInputValue(log.startTime),
      endTime: toTimeInputValue(log.endTime),
      completionStatus: log.completionStatus || 'completed',
      durationMinutes: minutesValue,
      workDescription: log.workDescription || '',
      remarks: log.remarks || '',
    });
    setFormError('');
    setSuccessMessage('');
  };

  const closeForm = () => {
    setFormMode(null);
    setEditingLog(null);
    setFormError('');
  };

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => {
      const next = {
        ...prev,
        [name]: value,
      };
      if (name === 'taskId') {
        const selectedTask = tasks.find((t) => t.id === value);
        const prevTask = tasks.find((t) => t.id === prev.taskId);
        if (selectedTask && (!prev.taskName.trim() || prev.taskName === prevTask?.title)) {
          next.taskName = selectedTask.title;
        }
      }
      if ((name === 'startTime' || name === 'endTime') && next.startTime && next.endTime) {
        const startIso = combineDateAndTimeToIso(next.workDate, next.startTime);
        const endIso = combineDateAndTimeToIso(next.workDate, next.endTime);
        if (startIso && endIso) {
          const diffSeconds = Math.floor(
            (new Date(endIso).getTime() - new Date(startIso).getTime()) / 1000
          );
          if (diffSeconds > 0 && diffSeconds <= 86400) {
            next.durationMinutes = String(Math.round((diffSeconds / 60) * 100) / 100);
          }
        }
      }
      return next;
    });
  };

  const validateForm = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formData.workDate)) {
      return 'Please select a valid work date.';
    }

    if (formData.taskName.trim().length > 160) {
      return 'Task name cannot exceed 160 characters.';
    }

    if (!formData.taskName.trim() && !formData.taskId) {
      return 'Please enter a task name or select an assigned task.';
    }

    const trimmedDesc = formData.workDescription.trim();
    if (trimmedDesc.length < 3) {
      return 'Work description must be at least 3 characters.';
    }
    if (trimmedDesc.length > 2000) {
      return 'Work description cannot exceed 2000 characters.';
    }

    const hasStart = Boolean(formData.startTime);
    const hasEnd = Boolean(formData.endTime);
    if (hasEnd && !hasStart) {
      return 'Start time is required when end time is provided.';
    }

    if (hasStart && hasEnd) {
      const startIso = combineDateAndTimeToIso(formData.workDate, formData.startTime);
      const endIso = combineDateAndTimeToIso(formData.workDate, formData.endTime);
      if (!startIso || !endIso) {
        return 'Please enter valid start and end times.';
      }
      const diffSeconds = Math.floor(
        (new Date(endIso).getTime() - new Date(startIso).getTime()) / 1000
      );
      if (diffSeconds <= 0 || diffSeconds > 86400) {
        return 'End time must be after start time (max 24 hours).';
      }
    } else if (formData.durationMinutes !== '') {
      const numericMinutes = Number(formData.durationMinutes);
      if (!Number.isFinite(numericMinutes) || numericMinutes <= 0 || numericMinutes > 1440) {
        return 'Duration must be greater than 0 and at most 1440 minutes (24 hours).';
      }
    } else if (formData.completionStatus === 'completed') {
      return 'Provide start and end time, or time spent in minutes, for completed work records.';
    }

    if (formData.remarks.trim().length > 1000) {
      return 'Remarks cannot exceed 1000 characters.';
    }

    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSaving(true);
    setFormError('');
    setSuccessMessage('');

    const startIso = formData.startTime
      ? combineDateAndTimeToIso(formData.workDate, formData.startTime)
      : null;
    const endIso = formData.endTime
      ? combineDateAndTimeToIso(formData.workDate, formData.endTime)
      : null;

    const payload = {
      workDate: formData.workDate,
      taskId: formData.taskId ? formData.taskId : null,
      taskName: formData.taskName.trim(),
      startTime: startIso,
      endTime: endIso,
      completionStatus: formData.completionStatus,
      workDescription: formData.workDescription.trim(),
      remarks: formData.remarks.trim(),
    };

    if (!(startIso && endIso) && formData.durationMinutes !== '') {
      payload.durationMinutes = Number(formData.durationMinutes);
    }

    try {
      if (formMode === 'create') {
        const res = await createWorkLogRequest(payload);
        setSuccessMessage(res.data?.message || 'Daily work log created successfully.');
      } else if (formMode === 'edit' && editingLog) {
        const res = await updateWorkLogRequest(editingLog.id, payload);
        setSuccessMessage(res.data?.message || 'Work log updated successfully.');
      }
      setFormMode(null);
      setEditingLog(null);
      await loadWorkLogs(buildFilterParams());
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save work log.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSingleDateChange = (value) => {
    setFilterDate(value);
    if (value) {
      setFilterStartDate('');
      setFilterEndDate('');
    }
  };

  const handleRangeChange = (field, value) => {
    setFilterDate('');
    if (field === 'start') {
      setFilterStartDate(value);
    } else {
      setFilterEndDate(value);
    }
  };

  const handleResetFilters = () => {
    setFilterDate('');
    setFilterStartDate('');
    setFilterEndDate('');
    setFilterTaskId('');
    setPageError('');
  };

  return (
    <section className="panel-card" aria-labelledby="work-logs-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Daily Work Logs</span>
          <h1 id="work-logs-heading" className="auth-title">
            My Work Logs
          </h1>
          <p className="auth-subtitle">
            Record daily work summaries, link optional assigned tasks, and review your logged
            history.
          </p>
        </div>

        <div className="table-actions">
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={() => loadWorkLogs(buildFilterParams())}
            disabled={isLoading || isRefreshing || isSaving}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className="primary-btn compact-btn"
            onClick={openCreateForm}
            disabled={isSaving}
          >
            + Log Work
          </button>
        </div>
      </div>

      {successMessage && (
        <div className="status-banner status-banner-success" role="status">
          {successMessage}
        </div>
      )}

      {pageError && (
        <div className="auth-alert" role="alert">
          {pageError}
        </div>
      )}

      <div className="dashboard-summary-grid">
        <div className="summary-stat-card">
          <span>Filtered Work Logs</span>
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
        <div className="summary-stat-card">
          <span>Tracked Task Timer Today ({taskTimerSummary.date || 'Today'})</span>
          <strong>{formatDuration(taskTimerSummary.totalElapsedSeconds)}</strong>
        </div>
      </div>

      <p className="report-note">
        <strong>Note on Totals:</strong> Logged Work Log duration and Tracked Task Timer duration
        are kept separate and are never added together, because a work log may describe time that
        was already recorded by a task timer.
      </p>

      {formMode && (
        <form className="employee-form-card" onSubmit={handleSubmit} noValidate>
          <div className="employee-form-header">
            <h2>{formMode === 'create' ? 'Create Daily Work Log' : 'Edit Work Log'}</h2>
            <button type="button" className="text-btn" onClick={closeForm} disabled={isSaving}>
              Cancel
            </button>
          </div>

          {formError && (
            <div className="auth-alert" role="alert">
              {formError}
            </div>
          )}

          <div className="employee-form-grid">
            <div className="form-field">
              <label htmlFor="workDate">Work Date</label>
              <input
                id="workDate"
                name="workDate"
                type="date"
                value={formData.workDate}
                onChange={handleFieldChange}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="taskId">Assigned Task (Optional)</label>
              <select
                id="taskId"
                name="taskId"
                className="form-select"
                value={formData.taskId}
                onChange={handleFieldChange}
                disabled={isSaving}
              >
                <option value="">No linked task</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title} ({formatCompletionStatusLabel(task.status)})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="taskName">Task Name</label>
              <input
                id="taskName"
                name="taskName"
                type="text"
                maxLength={160}
                placeholder="e.g. API Integration or Sprint Bugfix"
                value={formData.taskName}
                onChange={handleFieldChange}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="completionStatus">Completion Status</label>
              <select
                id="completionStatus"
                name="completionStatus"
                className="form-select"
                value={formData.completionStatus}
                onChange={handleFieldChange}
                disabled={isSaving}
              >
                <option value="pending">Pending</option>
                <option value="in-progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="startTime">Start Time (Optional)</label>
              <input
                id="startTime"
                name="startTime"
                type="time"
                value={formData.startTime}
                onChange={handleFieldChange}
                disabled={isSaving}
              />
            </div>

            <div className="form-field">
              <label htmlFor="endTime">End Time (Optional)</label>
              <input
                id="endTime"
                name="endTime"
                type="time"
                value={formData.endTime}
                onChange={handleFieldChange}
                disabled={isSaving}
              />
            </div>

            <div className="form-field">
              <label htmlFor="durationMinutes">
                Time Spent (Minutes){formData.startTime && formData.endTime ? ' · Auto' : ''}
              </label>
              <input
                id="durationMinutes"
                name="durationMinutes"
                type="number"
                min="0"
                max="1440"
                step="any"
                placeholder={
                  formData.completionStatus === 'completed'
                    ? 'e.g. 90 (or use Start/End time)'
                    : 'Optional until completed'
                }
                value={formData.durationMinutes}
                onChange={handleFieldChange}
                disabled={isSaving || Boolean(formData.startTime && formData.endTime)}
                required={
                  formData.completionStatus === 'completed' &&
                  !(formData.startTime && formData.endTime)
                }
              />
            </div>

            <div className="form-field">
              <label htmlFor="remarks">Remarks (Optional)</label>
              <input
                id="remarks"
                name="remarks"
                type="text"
                maxLength={1000}
                placeholder="Notes or blockers"
                value={formData.remarks}
                onChange={handleFieldChange}
                disabled={isSaving}
              />
            </div>
          </div>

          <div className="form-field form-field-spaced">
            <label htmlFor="workDescription">Work Description</label>
            <textarea
              id="workDescription"
              name="workDescription"
              className="form-textarea"
              rows={3}
              maxLength={2000}
              placeholder="Describe the work completed"
              value={formData.workDescription}
              onChange={handleFieldChange}
              disabled={isSaving}
              required
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isSaving}>
              {isSaving
                ? 'Saving...'
                : formMode === 'create'
                  ? 'Save Work Log'
                  : 'Update Work Log'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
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
            value={filterStartDate}
            onChange={(e) => handleRangeChange('start', e.target.value)}
          />
        </label>

        <label className="date-filter-field">
          <span>To</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter work logs to date"
            value={filterEndDate}
            onChange={(e) => handleRangeChange('end', e.target.value)}
          />
        </label>

        <select
          className="toolbar-select"
          aria-label="Filter work logs by task"
          value={filterTaskId}
          onChange={(e) => setFilterTaskId(e.target.value)}
        >
          <option value="">All tasks</option>
          {tasks.map((task) => (
            <option key={task.id} value={task.id}>
              {task.title}
            </option>
          ))}
        </select>

        {(filterDate || filterStartDate || filterEndDate || filterTaskId) && (
          <button type="button" className="table-btn" onClick={handleResetFilters}>
            Clear Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="empty-state">Loading your work logs...</p>
      ) : workLogs.length === 0 ? (
        <p className="empty-state">
          No work logs found for the selected filter. Click &ldquo;+ Log Work&rdquo; to add an
          entry.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Task Name</th>
                <th>Work Description</th>
                <th>Start Time</th>
                <th>End Time</th>
                <th>Time Spent</th>
                <th>Completion Status</th>
                <th>Remarks</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {workLogs.map((log) => (
                <tr key={log.id}>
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
                  <td>
                    <div className="table-actions">
                      <button
                        type="button"
                        className="table-btn"
                        onClick={() => openEditForm(log)}
                        disabled={isSaving}
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default EmployeeWorkLogsPage;
