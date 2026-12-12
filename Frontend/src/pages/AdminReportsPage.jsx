import { useCallback, useEffect, useState } from 'react';
import RealtimeStatusBadge from '../components/RealtimeStatusBadge';
import { HorizontalBarCard, StackedBreakdownCard } from '../components/VisualCharts';
import { useAdminMonitoringSocket } from '../hooks/useAdminMonitoringSocket';
import {
  getAttendanceReportRequest,
  getBreakReportRequest,
  getDailySummaryReportRequest,
  getEmployeesRequest,
  getIdleTimeReportRequest,
  getLeaveReportRequest,
  getTaskReportRequest,
  getWorkHoursReportRequest,
} from '../services/api';

const REPORT_TABS = [
  { id: 'attendance', label: 'Attendance' },
  { id: 'work-hours', label: 'Work Hours' },
  { id: 'breaks', label: 'Break Duration' },
  { id: 'idle-time', label: 'Idle Time' },
  { id: 'leaves', label: 'Leaves' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'daily-summary', label: 'Daily Summary' },
];

function formatTaskStatusLabel(status) {
  if (status === 'pending' || status === 'assigned') return 'Pending';
  if (status === 'in-progress') return 'In Progress';
  if (status === 'completed') return 'Completed';
  return status || 'Pending';
}

function getTodayString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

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
  return d.toLocaleString();
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

function AdminReportsPage() {
  const today = getTodayString();
  const [activeTab, setActiveTab] = useState('attendance');
  const [employees, setEmployees] = useState([]);

  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [employeeId, setEmployeeId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [reportData, setReportData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let ignore = false;
    async function loadEmployees() {
      try {
        const res = await getEmployeesRequest();
        if (!ignore) {
          setEmployees(res.data?.employees ?? []);
        }
      } catch {
        // Employee dropdown error is surfaced via main report if auth fails.
      }
    }
    loadEmployees();
    return () => {
      ignore = true;
    };
  }, []);

  const handleTabChange = useCallback((nextTab) => {
    setActiveTab(nextTab);
    setStatusFilter('all');
    setPriorityFilter('all');
    setIsLoading(true);
  }, []);

  const handleRefresh = useCallback(() => {
    setIsLoading(true);
    setRefreshTick((prev) => prev + 1);
  }, []);

  const handleSocketUpdate = useCallback(() => {
    setRefreshTick((prev) => prev + 1);
  }, []);

  const { connectionStatus } = useAdminMonitoringSocket({
    onStatusUpdated: handleSocketUpdate,
    onReconnectRefresh: handleSocketUpdate,
  });

  useEffect(() => {
    let ignore = false;

    async function fetchReport() {
      try {
        const params = {};
        if (startDate) params.startDate = startDate;
        if (endDate) params.endDate = endDate;
        if (employeeId) params.employeeId = employeeId;
        if (statusFilter !== 'all') params.status = statusFilter;
        if (activeTab === 'tasks' && priorityFilter !== 'all') {
          params.priority = priorityFilter;
        }

        let res;
        if (activeTab === 'attendance') {
          res = await getAttendanceReportRequest(params);
        } else if (activeTab === 'work-hours') {
          res = await getWorkHoursReportRequest(params);
        } else if (activeTab === 'breaks') {
          res = await getBreakReportRequest(params);
        } else if (activeTab === 'idle-time') {
          res = await getIdleTimeReportRequest(params);
        } else if (activeTab === 'leaves') {
          res = await getLeaveReportRequest(params);
        } else if (activeTab === 'tasks') {
          res = await getTaskReportRequest(params);
        } else {
          res = await getDailySummaryReportRequest(params);
        }

        if (ignore) return;
        setReportData(res.data || null);
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load report data.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchReport();
    return () => {
      ignore = true;
    };
  }, [activeTab, startDate, endDate, employeeId, statusFilter, priorityFilter, refreshTick]);

  return (
    <section className="panel-card" aria-labelledby="reports-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Admin Reports</span>
          <h1 id="reports-heading" className="auth-title">
            Reports &amp; Summaries
          </h1>
          <p className="auth-subtitle">
            Inspect attendance, net work hours, breaks, idle time, leave requests, task completion,
            and daily summaries.
          </p>
        </div>

        <div className="table-actions">
          <RealtimeStatusBadge status={connectionStatus} />
          <button type="button" className="table-btn" onClick={handleRefresh} disabled={isLoading}>
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div className="report-tabs" role="tablist" aria-label="Report categories">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`report-tab-btn${activeTab === tab.id ? ' report-tab-active' : ''}`}
            onClick={() => handleTabChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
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

        <select
          className="toolbar-select"
          aria-label="Filter by employee"
          value={employeeId}
          onChange={(e) => {
            setIsLoading(true);
            setEmployeeId(e.target.value);
          }}
        >
          <option value="">All employees</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}
            </option>
          ))}
        </select>

        {activeTab === 'attendance' && (
          <select
            className="toolbar-select"
            aria-label="Filter attendance status"
            value={statusFilter}
            onChange={(e) => {
              setIsLoading(true);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">All statuses</option>
            <option value="present">Present</option>
            <option value="active">Active Session</option>
            <option value="paused">Paused (Inactivity)</option>
            <option value="completed">Completed Session</option>
            <option value="on_leave">On Approved Leave</option>
            <option value="full-day">Full-Day Leave</option>
            <option value="half-day">Half-Day Leave</option>
            <option value="holiday">Holiday</option>
            <option value="absent">Absent</option>
          </select>
        )}

        {activeTab === 'breaks' && (
          <select
            className="toolbar-select"
            aria-label="Filter break status"
            value={statusFilter}
            onChange={(e) => {
              setIsLoading(true);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="active">Ongoing</option>
          </select>
        )}

        {activeTab === 'idle-time' && (
          <select
            className="toolbar-select"
            aria-label="Filter idle period status"
            value={statusFilter}
            onChange={(e) => {
              setIsLoading(true);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">All statuses</option>
            <option value="resolved">Resolved</option>
            <option value="active">Ongoing</option>
          </select>
        )}

        {activeTab === 'leaves' && (
          <select
            className="toolbar-select"
            aria-label="Filter leave status"
            value={statusFilter}
            onChange={(e) => {
              setIsLoading(true);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        )}

        {activeTab === 'tasks' && (
          <>
            <select
              className="toolbar-select"
              aria-label="Filter task status"
              value={statusFilter}
              onChange={(e) => {
                setIsLoading(true);
                setStatusFilter(e.target.value);
              }}
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="in-progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>

            <select
              className="toolbar-select"
              aria-label="Filter task priority"
              value={priorityFilter}
              onChange={(e) => {
                setIsLoading(true);
                setPriorityFilter(e.target.value);
              }}
            >
              <option value="all">All priorities</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </>
        )}

        {(startDate || endDate) && (
          <button
            type="button"
            className="table-btn"
            onClick={() => {
              setIsLoading(true);
              setStartDate('');
              setEndDate('');
            }}
          >
            All Dates
          </button>
        )}
      </div>

      {error && (
        <div className="auth-alert" role="alert">
          {error}
        </div>
      )}

      {isLoading ? (
        <p className="empty-state">Loading report...</p>
      ) : !reportData ? (
        <p className="empty-state">No report data available.</p>
      ) : (
        <>
          {activeTab === 'attendance' && (
            <>
              {reportData.summary && (
                <>
                  <div className="dashboard-summary-grid">
                    <div className="summary-stat-card">
                      <span>Present</span>
                      <strong>{reportData.summary.presentCount ?? 0}</strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Absent</span>
                      <strong>{reportData.summary.absentCount ?? 0}</strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Full-Day Leave</span>
                      <strong>{reportData.summary.fullDayLeaveCount ?? 0}</strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Half-Day Leave</span>
                      <strong>{reportData.summary.halfDayLeaveCount ?? 0}</strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Holiday</span>
                      <strong>{reportData.summary.holidayCount ?? 0}</strong>
                    </div>
                  </div>

                  <div className="analytics-grid">
                    <StackedBreakdownCard
                      title="Attendance Status Breakdown"
                      segments={[
                        {
                          label: 'Present',
                          value: reportData.summary.presentCount ?? 0,
                          colorClass: 'bar-fill-success',
                        },
                        {
                          label: 'Full-Day Leave',
                          value: reportData.summary.fullDayLeaveCount ?? 0,
                          colorClass: 'bar-fill-warning',
                        },
                        {
                          label: 'Half-Day Leave',
                          value: reportData.summary.halfDayLeaveCount ?? 0,
                          colorClass: 'bar-fill-accent',
                        },
                        {
                          label: 'Holiday',
                          value: reportData.summary.holidayCount ?? 0,
                          colorClass: 'bar-fill-info',
                        },
                        {
                          label: 'Absent',
                          value: reportData.summary.absentCount ?? 0,
                          colorClass: 'bar-fill-danger',
                        },
                      ]}
                    />
                  </div>
                </>
              )}

              {reportData.records?.length === 0 ? (
                <p className="empty-state">No attendance records match your filters.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Date</th>
                        <th>Attendance</th>
                        <th>Session</th>
                        <th>Login Time</th>
                        <th>Logout Time</th>
                        <th>Break Duration</th>
                        <th>Net Work</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.records.map((rec) => (
                        <tr key={rec.recordId}>
                          <td>{rec.employee?.name || '—'}</td>
                          <td>{rec.date}</td>
                          <td>
                            <span
                              className={`status-pill attendance-${
                                rec.attendanceStatus === 'present' && rec.leaveType
                                  ? 'on_leave'
                                  : rec.attendanceStatus
                              }`}
                            >
                              {rec.attendanceLabel || rec.attendanceStatus}
                            </span>
                          </td>
                          <td>{rec.sessionStatus || '—'}</td>
                          <td>{formatDateTime(rec.loginTime)}</td>
                          <td>{formatDateTime(rec.logoutTime)}</td>
                          <td>{formatDuration(rec.breakDurationSeconds)}</td>
                          <td>{formatDuration(rec.workDurationSeconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {activeTab === 'work-hours' && (
            <>
              {reportData.records?.length === 0 ? (
                <p className="empty-state">No work-hours records match your filters.</p>
              ) : (
                <>
                  <div className="analytics-grid">
                    <HorizontalBarCard
                      title="Net Productive Work by Employee Record"
                      items={reportData.records.slice(0, 8).map((row) => ({
                        label: `${row.employee?.name || 'Employee'} (${row.workDate})`,
                        value: row.netWorkDurationSeconds || 0,
                        displayValue: formatDuration(row.netWorkDurationSeconds),
                        colorClass: 'bar-fill-success',
                      }))}
                    />
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Work Date</th>
                          <th>Sessions</th>
                          <th>Session (Gross)</th>
                          <th>Breaks</th>
                          <th>Inactivity</th>
                          <th>Net Work</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.records.map((row) => (
                          <tr key={`${row.employee?.id}_${row.workDate}`}>
                            <td>{row.employee?.name || '—'}</td>
                            <td>{row.workDate}</td>
                            <td>{row.sessionCount}</td>
                            <td>{formatDuration(row.workSessionDurationSeconds)}</td>
                            <td>{formatDuration(row.breakDurationSeconds)}</td>
                            <td>{formatDuration(row.inactivityDurationSeconds)}</td>
                            <td>
                              <strong>{formatDuration(row.netWorkDurationSeconds)}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {reportData.dailyTotals?.length > 0 && (
                    <div className="report-subblock">
                      <h2 className="report-subheading">Daily Totals</h2>
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Employees</th>
                              <th>Gross</th>
                              <th>Breaks</th>
                              <th>Inactivity</th>
                              <th>Net Work</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reportData.dailyTotals.map((day) => (
                              <tr key={day.workDate}>
                                <td>{day.workDate}</td>
                                <td>{day.employeeCount}</td>
                                <td>{formatDuration(day.workSessionDurationSeconds)}</td>
                                <td>{formatDuration(day.breakDurationSeconds)}</td>
                                <td>{formatDuration(day.inactivityDurationSeconds)}</td>
                                <td>
                                  <strong>{formatDuration(day.netWorkDurationSeconds)}</strong>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {activeTab === 'breaks' && (
            <>
              {reportData.summary && (
                <div className="dashboard-summary-grid">
                  <div className="summary-stat-card">
                    <span>Total Breaks</span>
                    <strong>{reportData.summary.totalRecords ?? 0}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Completed Breaks</span>
                    <strong>{reportData.summary.completedBreaks ?? 0}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Ongoing Breaks</span>
                    <strong>{reportData.summary.activeBreaks ?? 0}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Total Break Duration</span>
                    <strong>{formatDuration(reportData.summary.totalDurationSeconds)}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Employees</span>
                    <strong>{reportData.summary.uniqueEmployees ?? 0}</strong>
                  </div>
                </div>
              )}

              {reportData.perEmployee?.length > 0 && (
                <>
                  <div className="analytics-grid">
                    <HorizontalBarCard
                      title="Break Duration by Type"
                      items={(reportData.byBreakType || []).map((t) => ({
                        label: `${t.breakTypeName} (${t.count})`,
                        value: t.totalDurationSeconds || 0,
                        displayValue: formatDuration(t.totalDurationSeconds),
                        colorClass: 'bar-fill-info',
                      }))}
                    />
                    <HorizontalBarCard
                      title="Break Duration by Employee"
                      items={reportData.perEmployee.slice(0, 8).map((row) => ({
                        label: row.employee?.name || 'Employee',
                        value: row.totalDurationSeconds || 0,
                        displayValue: formatDuration(row.totalDurationSeconds),
                        colorClass: 'bar-fill-accent',
                      }))}
                    />
                  </div>

                  <div className="report-subblock">
                    <h2 className="report-subheading">Break Totals by Employee</h2>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Total Breaks</th>
                          <th>Completed</th>
                          <th>Ongoing</th>
                          <th>Total Duration</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.perEmployee.map((row) => (
                          <tr key={row.employee?.id || row.employee}>
                            <td>{row.employee?.name || '—'}</td>
                            <td>{row.breakCount}</td>
                            <td>{row.completedCount}</td>
                            <td>{row.activeCount}</td>
                            <td>
                              <strong>{formatDuration(row.totalDurationSeconds)}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                </>
              )}

              {reportData.records?.length === 0 ? (
                <p className="empty-state">No break records match your filters.</p>
              ) : (
                <div className="report-subblock">
                  <h2 className="report-subheading">Break Records</h2>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Date</th>
                          <th>Break Type</th>
                          <th>Start Time</th>
                          <th>End Time</th>
                          <th>Duration</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.records.map((rec) => (
                          <tr key={rec.id}>
                            <td>{rec.employee?.name || '—'}</td>
                            <td>{rec.date}</td>
                            <td>{rec.breakTypeName}</td>
                            <td>{formatDateTime(rec.startTime)}</td>
                            <td>{rec.endTime ? formatDateTime(rec.endTime) : 'Ongoing'}</td>
                            <td>{formatDuration(rec.durationSeconds)}</td>
                            <td>
                              <span
                                className={`status-pill ${
                                  rec.status === 'active'
                                    ? 'status-pill-paused'
                                    : 'status-pill-active'
                                }`}
                              >
                                {rec.status === 'active' ? 'Ongoing' : 'Completed'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'idle-time' && (
            <>
              {reportData.summary && (
                <div className="dashboard-summary-grid">
                  <div className="summary-stat-card">
                    <span>Total Idle Periods</span>
                    <strong>{reportData.summary.totalRecords ?? 0}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Resolved Idle</span>
                    <strong>{reportData.summary.resolvedIdlePeriods ?? 0}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Ongoing Idle</span>
                    <strong>{reportData.summary.activeIdlePeriods ?? 0}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Total Idle Duration</span>
                    <strong>{formatDuration(reportData.summary.totalDurationSeconds)}</strong>
                  </div>
                  <div className="summary-stat-card">
                    <span>Employees</span>
                    <strong>{reportData.summary.uniqueEmployees ?? 0}</strong>
                  </div>
                </div>
              )}

              {reportData.perEmployee?.length > 0 && (
                <>
                  <div className="analytics-grid">
                    <HorizontalBarCard
                      title="Idle Time Breakdown by Employee"
                      items={reportData.perEmployee.slice(0, 8).map((row) => ({
                        label: `${row.employee?.name || 'Employee'} (${row.idleCount} periods)`,
                        value: row.totalDurationSeconds || 0,
                        displayValue: formatDuration(row.totalDurationSeconds),
                        colorClass: 'bar-fill-warning',
                      }))}
                    />
                  </div>
                  <div className="report-subblock">
                    <h2 className="report-subheading">Idle Time Totals by Employee</h2>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Idle Periods</th>
                          <th>Resolved</th>
                          <th>Ongoing</th>
                          <th>Total Idle Duration</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.perEmployee.map((row) => (
                          <tr key={row.employee?.id || row.employee}>
                            <td>{row.employee?.name || '—'}</td>
                            <td>{row.idleCount}</td>
                            <td>{row.resolvedCount}</td>
                            <td>{row.activeCount}</td>
                            <td>
                              <strong>{formatDuration(row.totalDurationSeconds)}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                </>
              )}

              {reportData.records?.length === 0 ? (
                <p className="empty-state">No idle periods match your filters.</p>
              ) : (
                <div className="report-subblock">
                  <h2 className="report-subheading">Idle Time Records</h2>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Employee</th>
                          <th>Date</th>
                          <th>Reason</th>
                          <th>Start Time</th>
                          <th>End Time</th>
                          <th>Duration</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.records.map((rec) => (
                          <tr key={rec.id}>
                            <td>{rec.employee?.name || '—'}</td>
                            <td>{rec.date}</td>
                            <td>{rec.reason || 'inactivity'}</td>
                            <td>{formatDateTime(rec.startTime)}</td>
                            <td>{rec.endTime ? formatDateTime(rec.endTime) : 'Ongoing'}</td>
                            <td>{formatDuration(rec.durationSeconds)}</td>
                            <td>
                              <span
                                className={`status-pill ${
                                  rec.status === 'active'
                                    ? 'status-pill-paused'
                                    : 'status-pill-active'
                                }`}
                              >
                                {rec.status === 'active' ? 'Ongoing' : 'Resolved'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'leaves' && (
            <>
              {reportData.records?.length === 0 ? (
                <p className="empty-state">No leave records match your filters.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Leave Date</th>
                        <th>Type</th>
                        <th>Reason</th>
                        <th>Status</th>
                        <th>Reviewer &amp; Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.records.map((rec) => (
                        <tr key={rec.id}>
                          <td>{rec.employee?.name || '—'}</td>
                          <td>{rec.leaveDate}</td>
                          <td>{rec.leaveType}</td>
                          <td>{rec.reason}</td>
                          <td>
                            <span className={`status-pill leave-${rec.status}`}>{rec.status}</span>
                          </td>
                          <td>
                            {rec.reviewedBy
                              ? `${rec.reviewedBy.name} (${formatDate(rec.reviewedAt)})`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {activeTab === 'tasks' && (
            <>
              {reportData.summary && (
                <div className="analytics-grid">
                  <StackedBreakdownCard
                    title="Task Status Distribution"
                    segments={[
                      {
                        label: 'Pending',
                        value: reportData.summary.pending ?? 0,
                        colorClass: 'bar-fill-warning',
                      },
                      {
                        label: 'In Progress',
                        value: reportData.summary.inProgress ?? 0,
                        colorClass: 'bar-fill-accent',
                      },
                      {
                        label: 'Completed',
                        value: reportData.summary.completed ?? 0,
                        colorClass: 'bar-fill-success',
                      },
                    ]}
                  />
                </div>
              )}
              {reportData.records?.length === 0 ? (
                <p className="empty-state">No tasks match your filters.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Task</th>
                        <th>Employee</th>
                        <th>Priority</th>
                        <th>Deadline</th>
                        <th>Status</th>
                        <th>Created</th>
                        <th>Completed</th>
                        <th>Tracked Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.records.map((rec) => (
                        <tr key={rec.id}>
                          <td>{rec.title}</td>
                          <td>{rec.assignedEmployee?.name || '—'}</td>
                          <td>
                            <span className={`priority-pill priority-${rec.priority}`}>
                              {rec.priority}
                            </span>
                          </td>
                          <td>{formatDate(rec.deadline)}</td>
                          <td>
                            <span className={`task-status-pill task-status-${rec.status}`}>
                              {formatTaskStatusLabel(rec.status)}
                            </span>
                          </td>
                          <td>{formatDate(rec.createdAt)}</td>
                          <td>{formatDate(rec.completedAt)}</td>
                          <td>{formatDuration(rec.trackedDurationSeconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {activeTab === 'daily-summary' && (
            <>
              {reportData.durationNote && (
                <p className="report-note">{reportData.durationNote}</p>
              )}

              {reportData.totals && (
                <>
                  <div className="dashboard-summary-grid">
                    <div className="summary-stat-card">
                      <span>Work-Session Net</span>
                      <strong>
                        {formatDuration(reportData.totals.workSessions?.netDurationSeconds)}
                      </strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Recorded Work Logs</span>
                      <strong>
                        {formatDuration(reportData.totals.workLogs?.recordedDurationSeconds)}
                      </strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Tracked Task Timers</span>
                      <strong>
                        {formatDuration(reportData.totals.taskTimers?.trackedDurationSeconds)}
                      </strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Break Duration</span>
                      <strong>
                        {formatDuration(reportData.totals.breaks?.totalDurationSeconds)}
                      </strong>
                    </div>
                    <div className="summary-stat-card">
                      <span>Inactivity Duration</span>
                      <strong>
                        {formatDuration(reportData.totals.inactivity?.totalDurationSeconds)}
                      </strong>
                    </div>
                  </div>

                  <div className="analytics-grid">
                    <HorizontalBarCard
                      title="Separate Duration Comparison (Non-Additive)"
                      items={[
                        {
                          label: 'Work-Session Net',
                          value: reportData.totals.workSessions?.netDurationSeconds || 0,
                          displayValue: formatDuration(
                            reportData.totals.workSessions?.netDurationSeconds
                          ),
                          colorClass: 'bar-fill-success',
                        },
                        {
                          label: 'Recorded Work Logs',
                          value: reportData.totals.workLogs?.recordedDurationSeconds || 0,
                          displayValue: formatDuration(
                            reportData.totals.workLogs?.recordedDurationSeconds
                          ),
                          colorClass: 'bar-fill-accent',
                        },
                        {
                          label: 'Tracked Task Timers',
                          value: reportData.totals.taskTimers?.trackedDurationSeconds || 0,
                          displayValue: formatDuration(
                            reportData.totals.taskTimers?.trackedDurationSeconds
                          ),
                          colorClass: 'bar-fill-info',
                        },
                        {
                          label: 'Break Duration',
                          value: reportData.totals.breaks?.totalDurationSeconds || 0,
                          displayValue: formatDuration(
                            reportData.totals.breaks?.totalDurationSeconds
                          ),
                          colorClass: 'bar-fill-warning',
                        },
                        {
                          label: 'Inactivity Duration',
                          value: reportData.totals.inactivity?.totalDurationSeconds || 0,
                          displayValue: formatDuration(
                            reportData.totals.inactivity?.totalDurationSeconds
                          ),
                          colorClass: 'bar-fill-danger',
                        },
                      ]}
                    />
                  </div>
                </>
              )}

              {reportData.perEmployee?.length === 0 ? (
                <p className="empty-state">No employee activity recorded for this range.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Employee</th>
                        <th>Session Net</th>
                        <th>Work Logs</th>
                        <th>Task Timers</th>
                        <th>Breaks</th>
                        <th>Inactivity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.perEmployee.map((row) => (
                        <tr key={row.employee?.id}>
                          <td>{row.employee?.name || '—'}</td>
                          <td>{formatDuration(row.workSessionNetDurationSeconds)}</td>
                          <td>{formatDuration(row.recordedWorkLogDurationSeconds)}</td>
                          <td>{formatDuration(row.trackedTaskDurationSeconds)}</td>
                          <td>{formatDuration(row.breakDurationSeconds)}</td>
                          <td>{formatDuration(row.inactivityDurationSeconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

export default AdminReportsPage;
