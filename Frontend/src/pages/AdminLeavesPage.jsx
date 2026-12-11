import { useCallback, useEffect, useState } from 'react';
import { useNotifications } from '../hooks/useNotifications';
import {
  adminMarkLeaveRequest,
  approveLeaveRequest,
  getAllLeavesRequest,
  getEmployeesRequest,
  rejectLeaveRequest,
} from '../services/api';

function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateDisplay(value) {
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

function createInitialMarkForm() {
  return {
    employeeId: '',
    leaveDate: getTodayIsoDate(),
    leaveType: 'full-day',
    reason: '',
    adminRemark: '',
  };
}

function AdminLeavesPage() {
  const { notifications } = useNotifications();
  const latestLeaveNotificationId =
    notifications.find((n) => n.type === 'leave_submitted')?.id || '';

  const [leaveRequests, setLeaveRequests] = useState([]);
  const [summary, setSummary] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [employees, setEmployees] = useState([]);

  const [employeeFilter, setEmployeeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [leaveTypeFilter, setLeaveTypeFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [showMarkForm, setShowMarkForm] = useState(false);
  const [markForm, setMarkForm] = useState(createInitialMarkForm);
  const [markError, setMarkError] = useState('');
  const [isMarking, setIsMarking] = useState(false);

  const [reviewTarget, setReviewTarget] = useState(null); // { action: 'approve' | 'reject', leave }
  const [reviewRemark, setReviewRemark] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [isReviewing, setIsReviewing] = useState(false);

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
        // Leave query surfaces auth/server errors.
      }
    }

    loadEmployees();
    return () => {
      ignore = true;
    };
  }, []);

  const buildParams = useCallback(() => {
    const params = {};
    if (employeeFilter) params.employeeId = employeeFilter;
    if (statusFilter !== 'all') params.status = statusFilter;
    if (leaveTypeFilter !== 'all') params.leaveType = leaveTypeFilter;
    if (dateFilter) params.date = dateFilter;
    return params;
  }, [dateFilter, employeeFilter, leaveTypeFilter, statusFilter]);

  useEffect(() => {
    let ignore = false;

    async function fetchLeaves() {
      try {
        const res = await getAllLeavesRequest(buildParams());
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
          setPageError(err.response?.data?.message || 'Unable to load leave records.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    fetchLeaves();
    return () => {
      ignore = true;
    };
  }, [buildParams, refreshTick, latestLeaveNotificationId]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  };

  const handleMarkChange = (event) => {
    const { name, value } = event.target;
    setMarkForm((prev) => ({ ...prev, [name]: value }));
  };

  const validateMarkForm = () => {
    if (!markForm.employeeId) {
      return 'Please select an active employee.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(markForm.leaveDate)) {
      return 'Please select a valid leave date.';
    }
    if (!['full-day', 'half-day'].includes(markForm.leaveType)) {
      return 'Leave type must be Full-Day or Half-Day.';
    }
    const reasonTrimmed = markForm.reason.trim();
    if (reasonTrimmed.length < 5 || reasonTrimmed.length > 500) {
      return 'Reason must be between 5 and 500 characters.';
    }
    if (markForm.adminRemark.trim().length > 500) {
      return 'Admin remark cannot exceed 500 characters.';
    }
    return '';
  };

  const handleMarkSubmit = async (event) => {
    event.preventDefault();
    if (isMarking) return;

    const validationError = validateMarkForm();
    if (validationError) {
      setMarkError(validationError);
      return;
    }

    setIsMarking(true);
    setMarkError('');
    setSuccessMessage('');

    try {
      const res = await adminMarkLeaveRequest({
        employeeId: markForm.employeeId,
        leaveDate: markForm.leaveDate,
        leaveType: markForm.leaveType,
        reason: markForm.reason.trim(),
        adminRemark: markForm.adminRemark.trim(),
      });
      setSuccessMessage(res.data?.message || 'Employee leave marked successfully.');
      setMarkForm(createInitialMarkForm());
      setShowMarkForm(false);
      setRefreshTick((prev) => prev + 1);
    } catch (err) {
      setMarkError(err.response?.data?.message || 'Failed to mark employee leave.');
    } finally {
      setIsMarking(false);
    }
  };

  const openReviewModal = (action, leave) => {
    setReviewTarget({ action, leave });
    setReviewRemark('');
    setReviewError('');
    setSuccessMessage('');
  };

  const handleConfirmReview = async (event) => {
    event.preventDefault();
    if (!reviewTarget || isReviewing) return;

    if (reviewRemark.trim().length > 500) {
      setReviewError('Admin remark cannot exceed 500 characters.');
      return;
    }

    setIsReviewing(true);
    setReviewError('');
    setPageError('');

    try {
      const { action, leave } = reviewTarget;
      const res =
        action === 'approve'
          ? await approveLeaveRequest(leave.id, reviewRemark.trim())
          : await rejectLeaveRequest(leave.id, reviewRemark.trim());

      setReviewTarget(null);
      setSuccessMessage(
        res.data?.message ||
          `Leave request ${action === 'approve' ? 'approved' : 'rejected'} successfully.`
      );
      setRefreshTick((prev) => prev + 1);
    } catch (err) {
      setReviewError(err.response?.data?.message || 'Failed to review leave request.');
    } finally {
      setIsReviewing(false);
    }
  };

  const activeEmployees = employees.filter((e) => e.isActive);
  const hasFilters = Boolean(
    employeeFilter || statusFilter !== 'all' || leaveTypeFilter !== 'all' || dateFilter
  );

  return (
    <section className="panel-card" aria-labelledby="admin-leaves-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Leave Administration</span>
          <h1 id="admin-leaves-heading" className="auth-title">
            Leave Management
          </h1>
          <p className="auth-subtitle">
            Review employee leave requests, approve or reject applications, and directly mark
            full-day or half-day leave.
          </p>
        </div>

        <div className="table-actions">
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={handleRefresh}
            disabled={isLoading || isRefreshing || isMarking || isReviewing}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button
            type="button"
            className="primary-btn compact-btn"
            onClick={() => {
              setShowMarkForm((prev) => !prev);
              setMarkError('');
              setSuccessMessage('');
            }}
            disabled={isMarking}
          >
            {showMarkForm ? 'Close Form' : '+ Mark Employee Leave'}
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
          <span>Matching Records</span>
          <strong>{summary.total ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Pending Requests</span>
          <strong>{summary.pending ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Approved Leaves</span>
          <strong>{summary.approved ?? 0}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Rejected Leaves</span>
          <strong>{summary.rejected ?? 0}</strong>
        </div>
      </div>

      {showMarkForm && (
        <form className="employee-form-card" onSubmit={handleMarkSubmit} noValidate>
          <div className="employee-form-header">
            <h2>Directly Mark Employee Leave</h2>
            <button
              type="button"
              className="text-btn"
              onClick={() => {
                setShowMarkForm(false);
                setMarkError('');
              }}
              disabled={isMarking}
            >
              Cancel
            </button>
          </div>

          {markError && (
            <div className="auth-alert" role="alert">
              {markError}
            </div>
          )}

          <div className="employee-form-grid">
            <div className="form-field">
              <label htmlFor="markEmployeeId">Employee</label>
              <select
                id="markEmployeeId"
                name="employeeId"
                className="form-select"
                value={markForm.employeeId}
                onChange={handleMarkChange}
                disabled={isMarking}
                required
              >
                <option value="">Select active employee</option>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="markLeaveDate">Leave Date</label>
              <input
                id="markLeaveDate"
                name="leaveDate"
                type="date"
                value={markForm.leaveDate}
                onChange={handleMarkChange}
                disabled={isMarking}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="markLeaveType">Leave Type</label>
              <select
                id="markLeaveType"
                name="leaveType"
                className="form-select"
                value={markForm.leaveType}
                onChange={handleMarkChange}
                disabled={isMarking}
              >
                <option value="full-day">Full-Day Leave</option>
                <option value="half-day">Half-Day Leave</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="markAdminRemark">Admin Remark (Optional)</label>
              <input
                id="markAdminRemark"
                name="adminRemark"
                type="text"
                maxLength={500}
                placeholder="Optional note"
                value={markForm.adminRemark}
                onChange={handleMarkChange}
                disabled={isMarking}
              />
            </div>
          </div>

          <div className="form-field form-field-spaced">
            <label htmlFor="markReason">Reason</label>
            <textarea
              id="markReason"
              name="reason"
              className="form-textarea"
              rows={2}
              maxLength={500}
              placeholder="Reason for marking leave (minimum 5 characters)"
              value={markForm.reason}
              onChange={handleMarkChange}
              disabled={isMarking}
              required
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isMarking}>
              {isMarking ? 'Saving...' : 'Mark Approved Leave'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter leaves by employee"
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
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
          aria-label="Filter leaves by status"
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
          aria-label="Filter leaves by type"
          value={leaveTypeFilter}
          onChange={(e) => setLeaveTypeFilter(e.target.value)}
        >
          <option value="all">All types</option>
          <option value="full-day">Full-Day</option>
          <option value="half-day">Half-Day</option>
        </select>

        <label className="date-filter-field">
          <span>Date</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter leaves by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </label>

        {hasFilters && (
          <button
            type="button"
            className="table-btn"
            onClick={() => {
              setEmployeeFilter('');
              setStatusFilter('all');
              setLeaveTypeFilter('all');
              setDateFilter('');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="empty-state">Loading leave records...</p>
      ) : leaveRequests.length === 0 ? (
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
                <th>Applied On</th>
                <th>Status</th>
                <th>Reviewer &amp; Remarks</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {leaveRequests.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="task-cell-title">{item.employee?.name || 'Employee'}</div>
                    {item.employee?.email && (
                      <div className="task-cell-desc">
                        {item.employee.email}
                        {item.employee.department ? ` · ${item.employee.department}` : ''}
                      </div>
                    )}
                  </td>
                  <td>{item.leaveDate}</td>
                  <td>
                    <div>{formatLeaveTypeLabel(item.leaveType)}</div>
                    {item.markedByAdmin && (
                      <div className="task-cell-desc">Marked by Admin</div>
                    )}
                  </td>
                  <td>{item.reason}</td>
                  <td>{formatDateDisplay(item.createdAt)}</td>
                  <td>
                    <span
                      className={`status-pill leave-${item.status}`}
                      style={{ textTransform: 'capitalize' }}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td>
                    {item.reviewedBy ? (
                      <div>
                        <div className="task-cell-title">
                          {item.reviewedBy.name} ({formatDateDisplay(item.reviewedAt)})
                        </div>
                        {item.adminRemark && (
                          <div className="task-cell-desc">{item.adminRemark}</div>
                        )}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {item.status === 'pending' ? (
                      <div className="table-actions">
                        <button
                          type="button"
                          className="table-btn table-btn-ok"
                          onClick={() => openReviewModal('approve', item)}
                          disabled={isReviewing}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="table-btn table-btn-warn"
                          onClick={() => openReviewModal('reject', item)}
                          disabled={isReviewing}
                        >
                          Reject
                        </button>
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

      {reviewTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-review-modal-title"
        >
          <form className="modal-card" onSubmit={handleConfirmReview} noValidate>
            <div className="employee-form-header">
              <h2 id="leave-review-modal-title">
                {reviewTarget.action === 'approve'
                  ? 'Approve Leave Request'
                  : 'Reject Leave Request'}
              </h2>
              <button
                type="button"
                className="text-btn"
                onClick={() => setReviewTarget(null)}
                disabled={isReviewing}
              >
                Close
              </button>
            </div>

            <p className="modal-subtitle">
              {reviewTarget.action === 'approve' ? 'Approve' : 'Reject'}{' '}
              <strong>{reviewTarget.leave.employee?.name || 'Employee'}</strong>&apos;s{' '}
              <strong>{formatLeaveTypeLabel(reviewTarget.leave.leaveType)}</strong> request for{' '}
              <strong>{reviewTarget.leave.leaveDate}</strong>?
            </p>

            {reviewError && (
              <div className="auth-alert" role="alert">
                {reviewError}
              </div>
            )}

            <div className="form-field">
              <label htmlFor="reviewAdminRemark">
                {reviewTarget.action === 'reject'
                  ? 'Rejection Reason / Remark (Optional)'
                  : 'Admin Remark (Optional)'}
              </label>
              <textarea
                id="reviewAdminRemark"
                className="form-textarea"
                rows={3}
                maxLength={500}
                placeholder="Enter optional remark for employee"
                value={reviewRemark}
                onChange={(e) => setReviewRemark(e.target.value)}
                disabled={isReviewing}
              />
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn compact-btn"
                onClick={() => setReviewTarget(null)}
                disabled={isReviewing}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`table-btn ${
                  reviewTarget.action === 'approve' ? 'table-btn-ok' : 'table-btn-warn'
                }`}
                disabled={isReviewing}
              >
                {isReviewing
                  ? 'Submitting...'
                  : reviewTarget.action === 'approve'
                    ? 'Confirm Approve'
                    : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

export default AdminLeavesPage;
