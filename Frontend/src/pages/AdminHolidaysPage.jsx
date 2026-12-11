import { useCallback, useEffect, useState } from 'react';
import {
  createHolidayRequest,
  getHolidaysRequest,
  updateHolidayRequest,
  updateHolidayStatusRequest,
} from '../services/api';

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createInitialForm() {
  return {
    name: '',
    date: getTodayIsoDate(),
    description: '',
    isActive: true,
  };
}

function AdminHolidaysPage() {
  const [holidays, setHolidays] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [formMode, setFormMode] = useState(null); // null | 'create' | 'edit'
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [formData, setFormData] = useState(createInitialForm);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [confirmDeactivateTarget, setConfirmDeactivateTarget] = useState(null);
  const [togglingId, setTogglingId] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  const buildParams = useCallback(() => {
    const params = {};
    if (statusFilter !== 'all') params.status = statusFilter;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    return params;
  }, [endDate, startDate, statusFilter]);

  useEffect(() => {
    let ignore = false;

    async function loadHolidays() {
      if (startDate && endDate && startDate > endDate) {
        if (!ignore) {
          setPageError('Start date cannot be after end date.');
          setIsLoading(false);
          setIsRefreshing(false);
        }
        return;
      }

      try {
        const res = await getHolidaysRequest(buildParams());
        if (ignore) return;
        setHolidays(res.data?.holidays ?? []);
        setPageError('');
      } catch (err) {
        if (!ignore) {
          setPageError(err.response?.data?.message || 'Unable to load holidays.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    loadHolidays();
    return () => {
      ignore = true;
    };
  }, [buildParams, startDate, endDate, refreshTick]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshTick((prev) => prev + 1);
  };

  const openCreateForm = () => {
    setFormMode('create');
    setEditingHoliday(null);
    setFormData(createInitialForm());
    setFormError('');
    setSuccessMessage('');
  };

  const openEditForm = (item) => {
    setFormMode('edit');
    setEditingHoliday(item);
    setFormData({
      name: item.name || '',
      date: item.date || getTodayIsoDate(),
      description: item.description || '',
      isActive: Boolean(item.isActive),
    });
    setFormError('');
    setSuccessMessage('');
  };

  const closeForm = () => {
    setFormMode(null);
    setEditingHoliday(null);
    setFormError('');
  };

  const handleFieldChange = (event) => {
    const { name, value, type, checked } = event.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const validateForm = () => {
    const trimmedName = formData.name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 120) {
      return 'Holiday name must be between 2 and 120 characters.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(formData.date)) {
      return 'Please select a valid holiday date.';
    }
    if (formData.description.trim().length > 300) {
      return 'Description cannot exceed 300 characters.';
    }
    return '';
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving) return;

    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setIsSaving(true);
    setFormError('');
    setSuccessMessage('');

    const payload = {
      name: formData.name.trim(),
      date: formData.date,
      description: formData.description.trim(),
      isActive: Boolean(formData.isActive),
    };

    try {
      if (formMode === 'create') {
        const res = await createHolidayRequest(payload);
        setSuccessMessage(res.data?.message || 'Holiday created successfully.');
      } else if (formMode === 'edit' && editingHoliday) {
        const res = await updateHolidayRequest(editingHoliday.id, payload);
        setSuccessMessage(res.data?.message || 'Holiday updated successfully.');
      }
      setFormMode(null);
      setEditingHoliday(null);
      setRefreshTick((prev) => prev + 1);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save holiday.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (item, nextActive) => {
    setTogglingId(item.id);
    setPageError('');
    setSuccessMessage('');

    try {
      const res = await updateHolidayStatusRequest(item.id, nextActive);
      setConfirmDeactivateTarget(null);
      setSuccessMessage(
        res.data?.message || `Holiday ${nextActive ? 'activated' : 'deactivated'} successfully.`
      );
      setRefreshTick((prev) => prev + 1);
    } catch (err) {
      setConfirmDeactivateTarget(null);
      setPageError(err.response?.data?.message || 'Failed to update holiday status.');
    } finally {
      setTogglingId('');
    }
  };

  const activeCount = holidays.filter((h) => h.isActive).length;
  const inactiveCount = holidays.length - activeCount;

  return (
    <section className="panel-card" aria-labelledby="admin-holidays-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Holiday Calendar</span>
          <h1 id="admin-holidays-heading" className="auth-title">
            Holiday Management
          </h1>
          <p className="auth-subtitle">
            Configure company holidays. Active holiday dates automatically reflect as Holiday in
            Attendance and Dashboard summaries.
          </p>
        </div>

        <div className="table-actions">
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={handleRefresh}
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
            + Add Holiday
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
          <span>Listed Holidays</span>
          <strong>{holidays.length}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Active Holidays</span>
          <strong>{activeCount}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Inactive Holidays</span>
          <strong>{inactiveCount}</strong>
        </div>
      </div>

      {formMode && (
        <form className="employee-form-card" onSubmit={handleSubmit} noValidate>
          <div className="employee-form-header">
            <h2>{formMode === 'create' ? 'Add Holiday' : 'Edit Holiday'}</h2>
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
              <label htmlFor="holidayName">Holiday Name</label>
              <input
                id="holidayName"
                name="name"
                type="text"
                maxLength={120}
                placeholder="e.g. Republic Day"
                value={formData.name}
                onChange={handleFieldChange}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="holidayDate">Holiday Date</label>
              <input
                id="holidayDate"
                name="date"
                type="date"
                value={formData.date}
                onChange={handleFieldChange}
                disabled={isSaving}
                required
              />
            </div>
          </div>

          <div className="form-field form-field-spaced">
            <label htmlFor="holidayDescription">Description (Optional)</label>
            <input
              id="holidayDescription"
              name="description"
              type="text"
              maxLength={300}
              placeholder="Optional holiday details"
              value={formData.description}
              onChange={handleFieldChange}
              disabled={isSaving}
            />
          </div>

          <label className="checkbox-field">
            <input
              type="checkbox"
              name="isActive"
              checked={formData.isActive}
              onChange={handleFieldChange}
              disabled={isSaving}
            />
            <span>Active (applied to attendance &amp; dashboard calculations)</span>
          </label>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isSaving}>
              {isSaving ? 'Saving...' : formMode === 'create' ? 'Create Holiday' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter holidays by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>

        <label className="date-filter-field">
          <span>From</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter holidays from date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </label>

        <label className="date-filter-field">
          <span>To</span>
          <input
            type="date"
            className="toolbar-date"
            aria-label="Filter holidays to date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </label>

        {(statusFilter !== 'all' || startDate || endDate) && (
          <button
            type="button"
            className="table-btn"
            onClick={() => {
              setStatusFilter('all');
              setStartDate('');
              setEndDate('');
              setPageError('');
            }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="empty-state">Loading holidays...</p>
      ) : holidays.length === 0 ? (
        <p className="empty-state">
          No holidays configured. Click &ldquo;+ Add Holiday&rdquo; to add one.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Holiday Name</th>
                <th>Description</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {holidays.map((item) => {
                const isBusy = togglingId === item.id;
                return (
                  <tr key={item.id}>
                    <td>{item.date}</td>
                    <td>
                      <div className="task-cell-title">{item.name}</div>
                    </td>
                    <td>{item.description || '—'}</td>
                    <td>
                      <span
                        className={`status-pill ${
                          item.isActive ? 'status-pill-active' : 'status-pill-inactive'
                        }`}
                      >
                        {item.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          type="button"
                          className="table-btn"
                          onClick={() => openEditForm(item)}
                          disabled={isSaving || isBusy}
                        >
                          Edit
                        </button>
                        {item.isActive ? (
                          <button
                            type="button"
                            className="table-btn table-btn-warn"
                            onClick={() => setConfirmDeactivateTarget(item)}
                            disabled={isSaving || isBusy}
                          >
                            Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="table-btn table-btn-ok"
                            onClick={() => handleStatusChange(item, true)}
                            disabled={isSaving || isBusy}
                          >
                            {isBusy ? 'Activating...' : 'Activate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {confirmDeactivateTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-holiday-title"
        >
          <div className="modal-card">
            <div className="employee-form-header">
              <h2 id="deactivate-holiday-title">Deactivate Holiday?</h2>
              <button
                type="button"
                className="text-btn"
                onClick={() => setConfirmDeactivateTarget(null)}
                disabled={Boolean(togglingId)}
              >
                Close
              </button>
            </div>
            <p className="modal-subtitle">
              Deactivating <strong>{confirmDeactivateTarget.name}</strong> (
              {confirmDeactivateTarget.date}) stops it from marking employees as Holiday in future
              attendance checks while preserving the record.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn compact-btn"
                onClick={() => setConfirmDeactivateTarget(null)}
                disabled={Boolean(togglingId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="table-btn table-btn-warn"
                onClick={() => handleStatusChange(confirmDeactivateTarget, false)}
                disabled={Boolean(togglingId)}
              >
                {togglingId ? 'Deactivating...' : 'Confirm Deactivate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AdminHolidaysPage;
