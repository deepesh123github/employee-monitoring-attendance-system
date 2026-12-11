import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getMyTaskTimersRequest,
  getMyTasksRequest,
  getMyWorkSessionsRequest,
  pauseTaskTimerRequest,
  resumeTaskTimerRequest,
  startTaskTimerRequest,
  stopTaskTimerRequest,
} from '../services/api';

const PAUSE_REASON_LABELS = {
  manual: 'Paused manually',
  inactivity: 'Paused due to inactivity',
  break: 'Paused during break',
  work_session_ended: 'Paused because work session ended',
};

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

function formatDateDisplay(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

function getTimerStatusClass(status) {
  if (status === 'active') return 'status-pill status-pill-active';
  if (status === 'paused') return 'status-pill status-pill-paused';
  return 'status-pill status-pill-idle';
}

function EmployeeTaskTimerPage() {
  const [tasks, setTasks] = useState([]);
  const [timerData, setTimerData] = useState({
    date: '',
    activeTimer: null,
    summary: { totalTimers: 0, hasOpenTimer: false, totalElapsedSeconds: 0 },
    todayTimers: [],
  });
  const [workSession, setWorkSession] = useState(null);
  const [onBreak, setOnBreak] = useState(false);
  const [tickOffset, setTickOffset] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [startingTaskId, setStartingTaskId] = useState('');
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);

  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const syncAll = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setIsRefreshing(true);
    }
    try {
      const [timersRes, tasksRes, sessionRes] = await Promise.all([
        getMyTaskTimersRequest(),
        getMyTasksRequest(),
        getMyWorkSessionsRequest(),
      ]);

      setTimerData({
        date: timersRes.data?.date || '',
        activeTimer: timersRes.data?.activeTimer || null,
        summary: timersRes.data?.summary || {
          totalTimers: 0,
          hasOpenTimer: false,
          totalElapsedSeconds: 0,
        },
        todayTimers: timersRes.data?.todayTimers || [],
      });
      setTickOffset(0);
      setTasks(tasksRes.data?.tasks || []);
      setWorkSession(sessionRes.data?.activeSession || null);
      setOnBreak(Boolean(sessionRes.data?.onBreak));
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load task timer data.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadInitial() {
      try {
        const [timersRes, tasksRes, sessionRes] = await Promise.all([
          getMyTaskTimersRequest(),
          getMyTasksRequest(),
          getMyWorkSessionsRequest(),
        ]);
        if (ignore) return;
        setTimerData({
          date: timersRes.data?.date || '',
          activeTimer: timersRes.data?.activeTimer || null,
          summary: timersRes.data?.summary || {
            totalTimers: 0,
            hasOpenTimer: false,
            totalElapsedSeconds: 0,
          },
          todayTimers: timersRes.data?.todayTimers || [],
        });
        setTickOffset(0);
        setTasks(tasksRes.data?.tasks || []);
        setWorkSession(sessionRes.data?.activeSession || null);
        setOnBreak(Boolean(sessionRes.data?.onBreak));
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Failed to load task timer data.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    loadInitial();
    return () => {
      ignore = true;
    };
  }, []);

  const activeTimer = timerData.activeTimer;
  const activeTimerId = activeTimer?.id || '';
  const activeTimerStatus = activeTimer?.status || '';
  const activeTimerElapsedBase = activeTimer?.elapsedSeconds || 0;

  useEffect(() => {
    if (activeTimerStatus !== 'active') {
      return undefined;
    }

    const timerId = setInterval(() => {
      setTickOffset((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timerId);
  }, [activeTimerId, activeTimerStatus, activeTimerElapsedBase]);

  useEffect(() => {
    if (!activeTimerId) {
      return undefined;
    }

    const pollId = setInterval(() => {
      syncAll({ silent: true });
    }, 20000);

    return () => clearInterval(pollId);
  }, [activeTimerId, syncAll]);

  const handleStartTimer = async (taskId) => {
    if (!taskId) {
      setError('Select a valid assigned task before starting a timer.');
      return;
    }
    if (activeTimer) {
      setError('You already have an open task timer. Stop or resume it before starting another.');
      return;
    }

    setActionBusy(true);
    setStartingTaskId(taskId);
    setError('');
    setSuccessMessage('');

    try {
      const response = await startTaskTimerRequest(taskId);
      setSuccessMessage(response.data?.message || 'Task timer started.');
      await syncAll({ silent: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start task timer.');
    } finally {
      setActionBusy(false);
      setStartingTaskId('');
    }
  };

  const handlePauseTimer = async () => {
    setActionBusy(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await pauseTaskTimerRequest();
      setSuccessMessage(response.data?.message || 'Task timer paused.');
      await syncAll({ silent: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to pause task timer.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleResumeTimer = async () => {
    setActionBusy(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await resumeTaskTimerRequest();
      setSuccessMessage(response.data?.message || 'Task timer resumed.');
      await syncAll({ silent: true });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to resume task timer.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmStopTimer = async () => {
    setActionBusy(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await stopTaskTimerRequest();
      setConfirmStopOpen(false);
      setSuccessMessage(response.data?.message || 'Task timer stopped.');
      await syncAll({ silent: true });
    } catch (err) {
      setConfirmStopOpen(false);
      setError(err.response?.data?.message || 'Failed to stop task timer.');
    } finally {
      setActionBusy(false);
    }
  };

  const liveElapsedSeconds =
    activeTimerStatus === 'active'
      ? activeTimerElapsedBase + tickOffset
      : activeTimerElapsedBase;

  const liveTotalTodaySeconds =
    (timerData.summary?.totalElapsedSeconds || 0) +
    (activeTimerStatus === 'active' ? tickOffset : 0);

  return (
    <section className="panel-card" aria-labelledby="task-timer-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Task Duration Tracking</span>
          <h1 id="task-timer-heading" className="auth-title">
            Task Timer
          </h1>
          <p className="auth-subtitle">
            Track time spent on your assigned tasks. Timers stay synchronized with the server.
          </p>
        </div>

        <button
          type="button"
          className="secondary-btn compact-btn"
          onClick={() => syncAll()}
          disabled={isLoading || isRefreshing || actionBusy}
        >
          {isRefreshing ? 'Refreshing...' : 'Refresh Timer'}
        </button>
      </div>

      {successMessage && (
        <div className="status-banner status-banner-success" role="status">
          {successMessage}
        </div>
      )}

      {error && (
        <div className="auth-alert" role="alert">
          {error}
        </div>
      )}

      {!isLoading && !workSession && (
        <div className="report-note" role="status">
          You do not currently have an active work session.{' '}
          <Link to="/employee">Go to Employee Workspace</Link> to start your work session before
          starting or resuming a task timer.
        </div>
      )}

      {!isLoading && workSession?.status === 'paused' && (
        <div className="report-note" role="status">
          Your work session is currently paused due to inactivity. Resume activity in{' '}
          <Link to="/employee">Employee Workspace</Link> before starting or resuming a task timer.
        </div>
      )}

      {!isLoading && onBreak && (
        <div className="report-note" role="status">
          You are currently on an active break. Task timers cannot run while a break is active.
        </div>
      )}

      {isLoading ? (
        <p className="empty-state">Loading task timer and assigned tasks...</p>
      ) : (
        <>
          <div className="session-status-box">
            <div className="session-status-top">
              <span className="session-status-label">Current Task Timer</span>
              <span className={getTimerStatusClass(activeTimer?.status || 'idle')}>
                {activeTimer ? activeTimer.status : 'No Active Timer'}
              </span>
            </div>

            <div className="session-timer-readout" aria-live="polite">
              {formatDuration(activeTimer ? liveElapsedSeconds : 0)}
            </div>

            {activeTimer ? (
              <>
                <div className="session-metrics-grid">
                  <div className="metric-item">
                    <span>Tracked Task</span>
                    <strong>{activeTimer.task?.title || 'Assigned Task'}</strong>
                  </div>
                  <div className="metric-item">
                    <span>Started At</span>
                    <strong>{formatTimeDisplay(activeTimer.startedAt)}</strong>
                  </div>
                  <div className="metric-item">
                    <span>State Detail</span>
                    <strong>
                      {activeTimer.status === 'active'
                        ? 'Counting'
                        : PAUSE_REASON_LABELS[activeTimer.pauseReason] || 'Paused'}
                    </strong>
                  </div>
                </div>

                <div className="table-actions session-action-row">
                  {activeTimer.status === 'active' && (
                    <button
                      type="button"
                      className="secondary-btn compact-btn"
                      onClick={handlePauseTimer}
                      disabled={actionBusy}
                    >
                      {actionBusy ? 'Updating...' : 'Pause Timer'}
                    </button>
                  )}

                  {activeTimer.status === 'paused' && (
                    <button
                      type="button"
                      className="primary-btn compact-btn"
                      onClick={handleResumeTimer}
                      disabled={actionBusy}
                    >
                      {actionBusy ? 'Resuming...' : 'Resume Timer'}
                    </button>
                  )}

                  <button
                    type="button"
                    className="table-btn table-btn-warn"
                    onClick={() => setConfirmStopOpen(true)}
                    disabled={actionBusy}
                  >
                    Stop Timer
                  </button>
                </div>
              </>
            ) : (
              <p className="modal-subtitle">
                No open task timer right now. Choose an assigned task below to start tracking.
              </p>
            )}
          </div>

          <div className="dashboard-summary-grid">
            <div className="summary-stat-card">
              <span>Tracked Task Sessions Today</span>
              <strong>{timerData.summary?.totalTimers ?? 0}</strong>
            </div>
            <div className="summary-stat-card">
              <span>Total Tracked Task Duration Today</span>
              <strong>{formatDuration(liveTotalTodaySeconds)}</strong>
            </div>
          </div>

          <div className="report-subblock">
            <h2 className="report-subheading">Assigned Tasks</h2>
            {tasks.length === 0 ? (
              <p className="empty-state">You have no assigned tasks yet.</p>
            ) : (
              <div className="task-card-list">
                {tasks.map((task) => {
                  const isTrackedNow = activeTimer?.task?.id === task.id;
                  const isStartingThis = actionBusy && startingTaskId === task.id;
                  const disableStart = actionBusy || Boolean(activeTimer);

                  return (
                    <article key={task.id} className="task-item-card">
                      <div className="task-item-top">
                        <div>
                          <h3 className="task-item-title">{task.title}</h3>
                          <p className="task-item-meta">
                            Deadline: {formatDateDisplay(task.deadline)} &middot; Assigned by{' '}
                            {task.assignedBy?.name || 'Admin'}
                          </p>
                        </div>
                        <div className="task-item-badges">
                          <span className={`priority-pill priority-${task.priority}`}>
                            {task.priority}
                          </span>
                          <span className={`task-status-pill task-status-${task.status}`}>
                            {task.status}
                          </span>
                        </div>
                      </div>

                      <p className="task-item-description">{task.description}</p>

                      <div className="task-item-actions">
                        {isTrackedNow ? (
                          <span className="status-pill status-pill-active">
                            Currently Tracked ({activeTimer.status})
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="table-btn table-btn-ok"
                            onClick={() => handleStartTimer(task.id)}
                            disabled={disableStart}
                            title={
                              activeTimer
                                ? 'Stop your current open task timer before starting a new one'
                                : 'Start tracking time on this task'
                            }
                          >
                            {isStartingThis ? 'Starting...' : 'Start Timer'}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="report-subblock">
            <h2 className="report-subheading">
              Today&apos;s Task Timer Sessions ({timerData.date || 'Today'})
            </h2>
            {timerData.todayTimers.length === 0 ? (
              <p className="empty-state">No task timer sessions recorded today.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Status</th>
                      <th>Pause Reason</th>
                      <th>Started</th>
                      <th>Ended</th>
                      <th>Elapsed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timerData.todayTimers.map((item) => {
                      const rowElapsed =
                        activeTimer?.id === item.id ? liveElapsedSeconds : item.elapsedSeconds;
                      return (
                        <tr key={item.id}>
                          <td>{item.task?.title || 'Task'}</td>
                          <td>
                            <span className={getTimerStatusClass(item.status)}>{item.status}</span>
                          </td>
                          <td>
                            {item.pauseReason
                              ? PAUSE_REASON_LABELS[item.pauseReason] || item.pauseReason
                              : '—'}
                          </td>
                          <td>{formatTimeDisplay(item.startedAt)}</td>
                          <td>{formatTimeDisplay(item.endedAt)}</td>
                          <td>{formatDuration(rowElapsed)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {confirmStopOpen && activeTimer && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="stop-timer-title">
          <div className="modal-card">
            <div className="employee-form-header">
              <h2 id="stop-timer-title">Stop Task Timer?</h2>
              <button
                type="button"
                className="text-btn"
                onClick={() => setConfirmStopOpen(false)}
                disabled={actionBusy}
              >
                Close
              </button>
            </div>
            <p className="modal-subtitle">
              Are you sure you want to stop the timer for{' '}
              <strong>{activeTimer.task?.title || 'this task'}</strong>? Completed timers cannot be
              resumed.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn compact-btn"
                onClick={() => setConfirmStopOpen(false)}
                disabled={actionBusy}
              >
                Keep Running
              </button>
              <button
                type="button"
                className="table-btn table-btn-warn"
                onClick={handleConfirmStopTimer}
                disabled={actionBusy}
              >
                {actionBusy ? 'Stopping...' : 'Confirm Stop'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default EmployeeTaskTimerPage;
