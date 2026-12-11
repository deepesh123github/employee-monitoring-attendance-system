import { useCallback, useEffect, useState } from 'react';
import {
  createBreakTypeRequest,
  getBreakTypesRequest,
  updateBreakTypeRequest,
  updateBreakTypeStatusRequest,
} from '../services/api';

const INITIAL_FORM = {
  name: '',
  category: 'custom',
  maxDurationMinutes: '15',
  description: '',
  isActive: true,
};

function AdminBreakTypesPage() {
  const [breakTypes, setBreakTypes] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [formMode, setFormMode] = useState(null); // null | 'create' | 'edit'
  const [editingType, setEditingType] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [confirmToggleTarget, setConfirmToggleTarget] = useState(null);
  const [togglingId, setTogglingId] = useState('');

  const buildParams = useCallback(() => {
    const params = {};
    if (statusFilter !== 'all') params.status = statusFilter;
    if (categoryFilter !== 'all') params.category = categoryFilter;
    return params;
  }, [categoryFilter, statusFilter]);

  const reloadBreakTypes = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setIsRefreshing(true);
      try {
        const res = await getBreakTypesRequest(buildParams());
        setBreakTypes(res.data?.breakTypes ?? []);
        setPageError('');
      } catch (err) {
        setPageError(err.response?.data?.message || 'Unable to load break types.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [buildParams]
  );

  useEffect(() => {
    let ignore = false;

    async function loadInitial() {
      try {
        const res = await getBreakTypesRequest(buildParams());
        if (ignore) return;
        setBreakTypes(res.data?.breakTypes ?? []);
        setPageError('');
      } catch (err) {
        if (!ignore) {
          setPageError(err.response?.data?.message || 'Unable to load break types.');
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
  }, [buildParams]);

  const openCreateForm = () => {
    setFormMode('create');
    setEditingType(null);
    setFormData(INITIAL_FORM);
    setFormError('');
    setSuccessMessage('');
  };

  const openEditForm = (item) => {
    setFormMode('edit');
    setEditingType(item);
    setFormData({
      name: item.name || '',
      category: item.category || 'custom',
      maxDurationMinutes:
        item.maxDurationMinutes !== null && item.maxDurationMinutes !== undefined
          ? String(item.maxDurationMinutes)
          : '',
      description: item.description || '',
      isActive: Boolean(item.isActive),
    });
    setFormError('');
    setSuccessMessage('');
  };

  const closeForm = () => {
    setFormMode(null);
    setEditingType(null);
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
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      return 'Break name must be between 2 and 60 characters.';
    }

    const durationNum = Number(formData.maxDurationMinutes);
    if (!Number.isFinite(durationNum) || durationNum < 1 || durationNum > 480) {
      return 'Configured duration must be a positive number between 1 and 480 minutes.';
    }

    if (formData.description.trim().length > 250) {
      return 'Description cannot exceed 250 characters.';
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
      category: formData.category,
      maxDurationMinutes: Math.round(Number(formData.maxDurationMinutes)),
      description: formData.description.trim(),
      isActive: Boolean(formData.isActive),
    };

    try {
      if (formMode === 'create') {
        const res = await createBreakTypeRequest(payload);
        setSuccessMessage(res.data?.message || 'Break type created successfully.');
      } else if (formMode === 'edit' && editingType) {
        const res = await updateBreakTypeRequest(editingType.id, payload);
        setSuccessMessage(res.data?.message || 'Break type updated successfully.');
      }
      setFormMode(null);
      setEditingType(null);
      await reloadBreakTypes({ silent: true });
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save break type.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStatusChange = async (item, nextActive) => {
    setTogglingId(item.id);
    setPageError('');
    setSuccessMessage('');
    try {
      const res = await updateBreakTypeStatusRequest(item.id, nextActive);
      setConfirmToggleTarget(null);
      setSuccessMessage(
        res.data?.message ||
          `Break type ${nextActive ? 'activated' : 'deactivated'} successfully.`
      );
      await reloadBreakTypes({ silent: true });
    } catch (err) {
      setConfirmToggleTarget(null);
      setPageError(err.response?.data?.message || 'Failed to update break type status.');
    } finally {
      setTogglingId('');
    }
  };

  const activeCount = breakTypes.filter((item) => item.isActive).length;
  const inactiveCount = breakTypes.length - activeCount;

  return (
    <section className="panel-card" aria-labelledby="break-types-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Break Configuration</span>
          <h1 id="break-types-heading" className="auth-title">
            Break Types Management
          </h1>
          <p className="auth-subtitle">
            Add, edit, and deactivate break types such as Lunch Break, Tea Break, or Custom Breaks.
          </p>
        </div>

        <div className="table-actions">
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={() => reloadBreakTypes()}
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
            + Add Break Type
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
          <span>Listed Break Types</span>
          <strong>{breakTypes.length}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Active Break Types</span>
          <strong>{activeCount}</strong>
        </div>
        <div className="summary-stat-card">
          <span>Inactive Break Types</span>
          <strong>{inactiveCount}</strong>
        </div>
      </div>

      {formMode && (
        <form className="employee-form-card" onSubmit={handleSubmit} noValidate>
          <div className="employee-form-header">
            <h2>{formMode === 'create' ? 'Add Break Type' : 'Edit Break Type'}</h2>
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
              <label htmlFor="breakTypeName">Break Name</label>
              <input
                id="breakTypeName"
                name="name"
                type="text"
                maxLength={60}
                placeholder="e.g. Lunch Break"
                value={formData.name}
                onChange={handleFieldChange}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="breakTypeCategory">Category</label>
              <select
                id="breakTypeCategory"
                name="category"
                className="form-select"
                value={formData.category}
                onChange={handleFieldChange}
                disabled={isSaving}
              >
                <option value="lunch">Lunch</option>
                <option value="tea">Tea</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="breakDurationMinutes">Configured Duration (Minutes)</label>
              <input
                id="breakDurationMinutes"
                name="maxDurationMinutes"
                type="number"
                min="1"
                max="480"
                step="1"
                placeholder="e.g. 30"
                value={formData.maxDurationMinutes}
                onChange={handleFieldChange}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="breakDescription">Description (Optional)</label>
              <input
                id="breakDescription"
                name="description"
                type="text"
                maxLength={250}
                placeholder="Notes for employees"
                value={formData.description}
                onChange={handleFieldChange}
                disabled={isSaving}
              />
            </div>
          </div>

          <label className="checkbox-field">
            <input
              type="checkbox"
              name="isActive"
              checked={formData.isActive}
              onChange={handleFieldChange}
              disabled={isSaving}
            />
            <span>Active (available for employees to start)</span>
          </label>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isSaving}>
              {isSaving
                ? 'Saving...'
                : formMode === 'create'
                  ? 'Create Break Type'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter break types by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>

        <select
          className="toolbar-select"
          aria-label="Filter break types by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          <option value="lunch">Lunch</option>
          <option value="tea">Tea</option>
          <option value="custom">Custom</option>
        </select>
      </div>

      {isLoading ? (
        <p className="empty-state">Loading break types...</p>
      ) : breakTypes.length === 0 ? (
        <p className="empty-state">
          No break types configured yet. Click &ldquo;+ Add Break Type&rdquo; to create one.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Break Name</th>
                <th>Category</th>
                <th>Duration</th>
                <th>Description</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {breakTypes.map((item) => {
                const isBusy = togglingId === item.id;
                return (
                  <tr key={item.id}>
                    <td>
                      <div className="task-cell-title">{item.name}</div>
                    </td>
                    <td style={{ textTransform: 'capitalize' }}>{item.category}</td>
                    <td>
                      {item.maxDurationMinutes ? `${item.maxDurationMinutes} min` : 'No limit'}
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
                            onClick={() => setConfirmToggleTarget(item)}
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

      {confirmToggleTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="deactivate-break-title"
        >
          <div className="modal-card">
            <div className="employee-form-header">
              <h2 id="deactivate-break-title">Deactivate Break Type?</h2>
              <button
                type="button"
                className="text-btn"
                onClick={() => setConfirmToggleTarget(null)}
                disabled={Boolean(togglingId)}
              >
                Close
              </button>
            </div>
            <p className="modal-subtitle">
              Deactivating <strong>{confirmToggleTarget.name}</strong> prevents employees from
              starting new breaks of this type. Existing historical break records and any currently
              active breaks remain preserved.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn compact-btn"
                onClick={() => setConfirmToggleTarget(null)}
                disabled={Boolean(togglingId)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="table-btn table-btn-warn"
                onClick={() => handleStatusChange(confirmToggleTarget, false)}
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

export default AdminBreakTypesPage;
