import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useEmployeeSession } from '../hooks/useEmployeeSession';
import {
  endBreakRequest,
  getActiveBreakTypesRequest,
  getMyBreaksRequest,
  startBreakRequest,
} from '../services/api';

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

function EmployeeBreakPanel({ showHistoryTable = false, showHistoryLink = false }) {
  const { sessionState, fetchSessionState } = useEmployeeSession();

  const [breakTypes, setBreakTypes] = useState([]);
  const [selectedBreakTypeId, setSelectedBreakTypeId] = useState('');
  const [breaksData, setBreaksData] = useState({
    date: '',
    activeBreak: null,
    todaySummary: {
      totalBreaks: 0,
      completedBreaks: 0,
      hasActiveBreak: false,
      totalDurationSeconds: 0,
    },
    todayBreaks: [],
    breakHistory: [],
  });
  const [dateFilter, setDateFilter] = useState('');
  const [tickOffset, setTickOffset] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const syncBreaks = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setIsRefreshing(true);
      try {
        const params = {};
        if (dateFilter) params.date = dateFilter;

        const [typesRes, myBreaksRes] = await Promise.all([
          getActiveBreakTypesRequest(),
          getMyBreaksRequest(params),
        ]);

        const types = typesRes.data?.breakTypes ?? [];
        const data = myBreaksRes.data || {};
        setBreakTypes(types);
        setSelectedBreakTypeId((prev) => {
          if (prev && types.some((t) => t.id === prev)) return prev;
          return types[0]?.id || '';
        });
        setBreaksData({
          date: data.date || '',
          activeBreak: data.activeBreak || null,
          todaySummary: data.todaySummary || {
            totalBreaks: 0,
            completedBreaks: 0,
            hasActiveBreak: false,
            totalDurationSeconds: 0,
          },
          todayBreaks: data.todayBreaks || [],
          breakHistory: data.breakHistory || data.todayBreaks || [],
        });
        setTickOffset(0);
        setError('');
      } catch (err) {
        setError(err.response?.data?.message || 'Unable to load break details.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [dateFilter]
  );

  useEffect(() => {
    let ignore = false;

    async function loadInitial() {
      try {
        const params = {};
        if (dateFilter) params.date = dateFilter;

        const [typesRes, myBreaksRes] = await Promise.all([
          getActiveBreakTypesRequest(),
          getMyBreaksRequest(params),
        ]);

        if (ignore) return;
        const types = typesRes.data?.breakTypes ?? [];
        const data = myBreaksRes.data || {};

        setBreakTypes(types);
        setSelectedBreakTypeId((prev) => {
          if (prev && types.some((t) => t.id === prev)) return prev;
          return types[0]?.id || '';
        });
        setBreaksData({
          date: data.date || '',
          activeBreak: data.activeBreak || null,
          todaySummary: data.todaySummary || {
            totalBreaks: 0,
            completedBreaks: 0,
            hasActiveBreak: false,
            totalDurationSeconds: 0,
          },
          todayBreaks: data.todayBreaks || [],
          breakHistory: data.breakHistory || data.todayBreaks || [],
        });
        setTickOffset(0);
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load break details.');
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
  }, [dateFilter]);

  const activeBreak = breaksData.activeBreak;
  const activeBreakId = activeBreak?.id || '';
  const activeBreakBaseSeconds = activeBreak?.elapsedSeconds || 0;

  useEffect(() => {
    if (!activeBreakId) {
      return undefined;
    }

    const timerId = setInterval(() => {
      setTickOffset((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timerId);
  }, [activeBreakId, activeBreakBaseSeconds]);

  const activeWorkSession = sessionState.activeSession;
  const canStartBreak =
    Boolean(activeWorkSession) &&
    activeWorkSession.status === 'active' &&
    !activeBreak &&
    Boolean(selectedBreakTypeId) &&
    breakTypes.length > 0;

  const handleStartBreak = async () => {
    if (actionBusy || activeBreak) return;
    if (!selectedBreakTypeId) {
      setError('Please select an active break type.');
      return;
    }

    setActionBusy(true);
    setError('');
    setSuccessMessage('');

    try {
      const res = await startBreakRequest(selectedBreakTypeId);
      setSuccessMessage(res.data?.message || 'Break started. Your work timer is paused.');
      await Promise.all([syncBreaks({ silent: true }), fetchSessionState()]);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start break.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleEndBreak = async () => {
    if (actionBusy || !activeBreak) return;
    setActionBusy(true);
    setError('');
    setSuccessMessage('');

    try {
      const res = await endBreakRequest();
      const autoResumedNote = res.data?.taskTimerAutoResumed
        ? ' Your previously running task timer resumed automatically.'
        : '';
      setSuccessMessage((res.data?.message || 'Break ended successfully.') + autoResumedNote);
      await Promise.all([syncBreaks({ silent: true }), fetchSessionState()]);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to end break.');
    } finally {
      setActionBusy(false);
    }
  };

  const liveBreakSeconds = activeBreak ? activeBreakBaseSeconds + tickOffset : 0;
  const historyRows = breaksData.breakHistory || [];

  return (
    <div className="report-subblock">
      <div className="employee-form-header">
        <div>
          <h2 className="report-subheading">Break Management</h2>
        </div>
        <div className="table-actions">
          <button
            type="button"
            className="table-btn"
            onClick={() => syncBreaks()}
            disabled={isLoading || isRefreshing || actionBusy}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh Breaks'}
          </button>
          {showHistoryLink && (
            <Link to="/employee/breaks" className="table-btn link-btn">
              Break History ({breaksData.todaySummary.totalBreaks})
            </Link>
          )}
        </div>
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

      {isLoading ? (
        <p className="empty-state">Loading break status...</p>
      ) : (
        <div className="session-status-box">
          <div className="session-status-top">
            <span className="session-status-label">Break Status</span>
            <span
              className={`status-pill ${
                activeBreak ? 'status-pill-paused' : 'status-pill-idle'
              }`}
            >
              {activeBreak ? `On Break (${activeBreak.breakTypeName})` : 'Not On Break'}
            </span>
          </div>

          {activeBreak ? (
            <>
              <div className="session-timer-readout" aria-live="polite">
                {formatDuration(liveBreakSeconds)}
              </div>
              <div className="session-metrics-grid">
                <div className="metric-item">
                  <span>Break Type</span>
                  <strong>{activeBreak.breakTypeName}</strong>
                </div>
                <div className="metric-item">
                  <span>Started At</span>
                  <strong>{formatTimeDisplay(activeBreak.startTime)}</strong>
                </div>
                <div className="metric-item">
                  <span>Configured Limit</span>
                  <strong>
                    {activeBreak.breakType?.maxDurationMinutes
                      ? `${activeBreak.breakType.maxDurationMinutes} min`
                      : 'No limit'}
                  </strong>
                </div>
              </div>
              <div className="session-action-row">
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleEndBreak}
                  disabled={actionBusy}
                >
                  {actionBusy ? 'Ending Break...' : 'End Break'}
                </button>
              </div>
            </>
          ) : (
            <>
              {!activeWorkSession ? (
                <p className="modal-subtitle">
                  Start an active work session before starting a break.
                </p>
              ) : activeWorkSession.status === 'paused' ? (
                <p className="modal-subtitle">
                  Your work session is paused due to inactivity. Resume activity before starting a
                  break.
                </p>
              ) : breakTypes.length === 0 ? (
                <p className="modal-subtitle">
                  No active break types are currently configured by your administrator.
                </p>
              ) : (
                <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
                  <select
                    className="toolbar-select"
                    aria-label="Select active break type"
                    value={selectedBreakTypeId}
                    onChange={(e) => setSelectedBreakTypeId(e.target.value)}
                    disabled={actionBusy}
                    style={{ flex: '1 1 220px' }}
                  >
                    {breakTypes.map((bt) => (
                      <option key={bt.id} value={bt.id}>
                        {bt.name}
                        {bt.maxDurationMinutes ? ` (${bt.maxDurationMinutes} min)` : ''}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="primary-btn compact-btn"
                    onClick={handleStartBreak}
                    disabled={!canStartBreak || actionBusy}
                  >
                    {actionBusy ? 'Starting Break...' : 'Start Break'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {showHistoryTable && !isLoading && (
        <div className="report-subblock">
          <div className="panel-header" style={{ marginBottom: 12 }}>
            <h2 className="report-subheading">My Break History</h2>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <label className="date-filter-field">
                <span>Date</span>
                <input
                  type="date"
                  className="toolbar-date"
                  aria-label="Filter break history by date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                />
              </label>
              {dateFilter && (
                <button
                  type="button"
                  className="table-btn"
                  onClick={() => setDateFilter('')}
                >
                  All Dates
                </button>
              )}
            </div>
          </div>

          {historyRows.length === 0 ? (
            <p className="empty-state">
              {dateFilter
                ? `No breaks recorded on ${dateFilter}.`
                : 'No breaks recorded yet.'}
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Break Type</th>
                    <th>Start Time</th>
                    <th>End Time</th>
                    <th>Duration</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.map((item) => {
                    const rowDuration =
                      item.id === activeBreak?.id ? liveBreakSeconds : item.elapsedSeconds;
                    return (
                      <tr key={item.id}>
                        <td>{item.date}</td>
                        <td>
                          <div className="task-cell-title">{item.breakTypeName}</div>
                          {item.breakType && item.breakType.isActive === false && (
                            <div className="task-cell-desc">Deactivated type (preserved)</div>
                          )}
                        </td>
                        <td>{formatTimeDisplay(item.startTime)}</td>
                        <td>{item.endTime ? formatTimeDisplay(item.endTime) : 'Active'}</td>
                        <td>{formatDuration(rowDuration)}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              item.status === 'active'
                                ? 'status-pill-paused'
                                : 'status-pill-idle'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default EmployeeBreakPanel;
