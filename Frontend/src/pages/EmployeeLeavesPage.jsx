import { useCallback, useEffect, useState } from 'react';
import { useNotifications } from '../hooks/useNotifications';
import { getMyLeavesRequest, submitLeaveRequest } from '../services/api';

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatAppliedDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

function formatLeaveTypeLabel(leaveType) {
  if (leaveType === 'full-day') return 'Full-Day';
  if (leaveType === 'half-day') return 'Half-Day';
  return leaveType || '—';
}

function createInitialForm() {
  return {
    leaveDate: getTodayIsoDate(),
    leaveType: 'full-day',
    reason: '',
  };
}

function EmployeeLeavesPage() {
  const { notifications } = useNotifications();
  const latestLeaveNotificationId =
    notifications.find(
      (n) => n.type === 'leave_approved' || n.type === 'leave_rejected'
    )?.id || '';

  const [leaveRequests, setLeaveRequests] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });

  const [statusFilter, setStatusFilter] = useState('all');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(createInitialForm);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const buildParams = useCallback(() => {
    const params = {};
    if (statusFilter !== 'all') params.status = statusFilter;
    if (leaveTypeFilter !== 'all') params.leaveType = leaveTypeFilter;
    if (fromDate) params.from = fromDate;
    if (toDate) params.to = toDate;
    return params;
  }, [fromDate, leaveTypeFilter, statusFilter, toDate]);

  useEffect(() => {
    let ignore = false;

    async function loadLeaves() {
      if (fromDate && toDate && fromDate > toDate) {
        if (!ignore) {
          setPageError('From date cannot be after To date.');
          setIsLoading(false);
          setIsRefreshing(false);
        }
        return;
      }

      try {
        const res = await getMyLeavesRequest(buildParams());
        if (ignore) return;
        setLeaveRequests(res.data?.leaveRequests ?? []);
        setSummary(
          res.data?.summary ?? {
            total: 0,
            pending: 0,
            approved: 0,
            rejected: 0,
          }
        );
        setPageError('');
      } catch (err) {
        if (!ignore) {
          setPageError(err.response?.data?.message || 'Unable to load leave history.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    loadLeaves();
    return () => {
      ignore = true;
    };
  }, [buildParams, fromDate, toDate, refreshTick, latestLeaveNotificationId]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  };

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const validateForm = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formData.leaveDate)) {
      return 'Please select a valid leave date.';
    }
    const today = getTodayIsoDate();
    if (formData.leaveDate < today) {
      return 'Leave date cannot be in the past.';
    }
    if (!['full-day', 'half-day'].includes(formData.leaveType)) {
      return 'Please select Full-Day or Half-Day leave.';
    }
    const trimmedReason = formData.reason.trim();
    if (trimmedReason.length < 5 || trimmedReason.length > 500) {
      return 'Reason must be between 5 and 500 characters.';
    }
    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSubmitting(true);
    setFormError('');
    setSuccessMessage('');

    try {
      const res = await submitLeaveRequest({
        leaveDate: formData.leaveDate,
        leaveType: formData.leaveType,
        reason: formData.reason.trim(),
      });
      setSuccessMessage(res.data?.message || 'Leave request submitted successfully.');
      setFormData(createInitialForm());
      setShowForm(false);
      setRefreshTick((prev) => prev + 1);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to submit leave request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasFilters = Boolean(statusFilter !== 'all' || leaveTypeFilter !== 'all' || fromDate || toDate);

  return (
    <section className="panel-card" aria-labelledby="employee-leaves-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Leave Management</span>
          <h1 id="employee-leaves-heading" className="auth-title">
            My Leave Requests
          </h1>
          <p className="auth-subtitle">
            Apply for full-day or half-day leave and track Admin approval status.
          </p>
        </div>

        <div className="table-actions">
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={handleRefresh}
            disabled={isLoading || isRefreshing || isSubmitting}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className="primary-btn compact-btn"
            onClick={() => {
              setShowForm((prev) => !prev);
              setFormError('');
              setSuccessMessage('');
            }}
            disabled={isSubmitting}
          >
            {showForm ? 'Close Form' : '+ Apply Leave'}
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
          <span>Total Requests</span>
          <strong>{summary.total ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Pending</span>
          <strong>{summary.pending ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Approved</span>
          <strong>{summary.approved ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Rejected</span>
          <strong>{summary.rejected ?? 0}</strong>
        </div>
      </div>

      {showForm && (
        <form className="employee-form-card" onSubmit={handleSubmit} noValidate>
          <div className="employee-form-header">
            <h2>Apply for Leave</h2>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setShowForm(false);
                setFormError('');
              }}
              disabled={isSubmitting}
            >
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
              <label htmlFor="empLeaveDate">Leave Date</label>
              <input
                id="empLeaveDate"
                name="leaveDate"
                type="date"
                min={getTodayIsoDate()}
                value={formData.leaveDate}
                onChange={handleFieldChange}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="empLeaveType">Leave Type</label>
              <select
                id="empLeaveType"
                name="leaveType"
                className="form-select"
                value={formData.leaveType}
                onChange={handleFieldChange}
                disabled={isSubmitting}
              >
                <option value="full-day">Full-Day Leave</option>
                <option value="half-day">Half-Day Leave</option>
              </select>
            </div>
          </div>

          <div className="form-field form-field-spaced">
            <label htmlFor="empLeaveReason">Reason for Leave</label>
            <textarea
              id="empLeaveReason"
              name="reason"
              className="form-textarea"
              rows={3}
              maxLength={500}
              placeholder="Briefly explain your leave reason (minimum 5 characters)"
              value={formData.reason}
              onChange={handleFieldChange}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting...' : 'Submit Leave Request'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter leave requests by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>

        <select
          className="toolbar-select"
          aria-label="Filter leave requests by type"
          value={leaveTypeFilter}
          onChange={(e) => setLeaveTypeFilter(e.target.value)}
        >
          <option value="all">All types</option>
          <option value="full-day">Full-Day</option>
          <option value="half-day">Half-Day</option>
        </select>

        <label className="date-filter-field">
          <span>From</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter leave history from date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </label>

        <label className="date-filter-field">
          <span>To</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter leave history to date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
          />
        </label>

        {hasFilters && (
          <button
            type="button"
            className="table-btn"
            onClick={() => {
              setStatusFilter('all');
              setLeaveTypeFilter('all');
              setFromDate('');
              setToDate('');
              setPageError('');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="empty-state">Loading your leave history...</p>
      ) : leaveRequests.length === 0 ? (
        <p className="empty-state">
          No leave requests found. Click &ldquo;+ Apply Leave&rdquo; to submit a request.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Leave Date</th>
                <th>Leave Type</th>
                <th>Reason</th>
                <th>Applied On</th>
                <th>Status</th>
                <th>Admin Remarks</th>
              </tr>
            </thead>
            <tbody>
              {leaveRequests.map((reqItem) => (
                <tr key={reqItem.id}>
                  <td>{reqItem.leaveDate}</td>
                  <td>{formatLeaveTypeLabel(reqItem.leaveType)}</td>
                  <td>{reqItem.reason}</td>
                  <td>{formatAppliedDate(reqItem.createdAt)}</td>
                  <td>
                    <span
                      className={`status-pill leave-${reqItem.status}`}
                      style={{ textTransform: 'capitalize' }}
                    >
                      {reqItem.status}
                    </span>
                  </td>
                  <td>
                    {reqItem.adminRemark ? (
                      <div>
                        <div className="task-cell-title">{reqItem.adminRemark}</div>
                        {reqItem.reviewedBy?.name && (
                          <div className="task-cell-desc">Reviewed by {reqItem.reviewedBy.name}</div>
                        )}
                      </div>
                    ) : reqItem.reviewedBy?.name ? (
                      <div className="task-cell-desc">Reviewed by {reqItem.reviewedBy.name}</div>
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
    </section>
  );
}

export default EmployeeLeavesPage;
