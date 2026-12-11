import { useCallback, useEffect, useState } from 'react';
import {
  createEmployeeRequest,
  getEmployeesRequest,
  resetEmployeePasswordRequest,
  updateEmployeeRequest,
  updateEmployeeStatusRequest,
} from '../services/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INITIAL_FORM = {
  name: '',
  email: '',
  password: '',
  department: '',
  isActive: true,
};

function EmployeesPage() {
  const [employees, setEmployees] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [formMode, setFormMode] = useState(null); // null | 'add' | 'edit'
  const [editingId, setEditingId] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const loadEmployees = useCallback(async (searchValue, statusValue) => {
    setIsLoading(true);
    setPageError('');
    try {
      const params = {};
      if (searchValue.trim()) {
        params.search = searchValue.trim();
      }
      if (statusValue !== 'all') {
        params.status = statusValue;
      }
      const response = await getEmployeesRequest(params);
      setEmployees(response.data?.employees ?? []);
    } catch (err) {
      setPageError(
        err.response?.data?.message || 'Failed to load employees. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEmployees(search, statusFilter);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, statusFilter, loadEmployees]);

  function openAddForm() {
    setFormMode('add');
    setEditingId(null);
    setFormData(INITIAL_FORM);
    setShowPassword(false);
    setFormError('');
    setSuccessMessage('');
  }

  function openEditForm(employee) {
    setFormMode('edit');
    setEditingId(employee.id);
    setFormData({
      name: employee.name || '',
      email: employee.email || '',
      password: '',
      department: employee.department || '',
      isActive: Boolean(employee.isActive),
    });
    setShowPassword(false);
    setFormError('');
    setSuccessMessage('');
  }

  function closeForm() {
    setFormMode(null);
    setEditingId(null);
    setFormData(INITIAL_FORM);
    setFormError('');
  }

  function validateForm() {
    if (formData.name.trim().length < 2) {
      return 'Name must be at least 2 characters.';
    }
    if (!EMAIL_REGEX.test(formData.email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (formMode === 'add' && formData.password.length < 6) {
      return 'Password must be at least 6 characters.';
    }
    return '';
  }

  async function handleFormSubmit(event) {
    event.preventDefault();
    if (isSaving) {
      return;
    }

    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormError('');
    setSuccessMessage('');
    setIsSaving(true);

    try {
      if (formMode === 'add') {
        const response = await createEmployeeRequest({
          name: formData.name.trim(),
          email: formData.email.trim(),
          password: formData.password,
          department: formData.department.trim(),
          isActive: formData.isActive,
        });
        setSuccessMessage(
          response.data?.message || 'Employee account created successfully.'
        );
      } else if (formMode === 'edit' && editingId) {
        const response = await updateEmployeeRequest(editingId, {
          name: formData.name.trim(),
          email: formData.email.trim(),
          department: formData.department.trim(),
          isActive: formData.isActive,
        });
        setSuccessMessage(response.data?.message || 'Employee updated successfully.');
      }

      closeForm();
      await loadEmployees(search, statusFilter);
    } catch (err) {
      setFormError(
        err.response?.data?.message || 'Unable to save employee. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleStatus(employee) {
    if (togglingId) {
      return;
    }

    setPageError('');
    setSuccessMessage('');
    setTogglingId(employee.id);

    try {
      const nextStatus = !employee.isActive;
      const response = await updateEmployeeStatusRequest(employee.id, nextStatus);
      setSuccessMessage(
        response.data?.message ||
          `Employee account ${nextStatus ? 'activated' : 'deactivated'} successfully.`
      );
      await loadEmployees(search, statusFilter);
    } catch (err) {
      setPageError(
        err.response?.data?.message || 'Unable to update employee status.'
      );
    } finally {
      setTogglingId(null);
    }
  }

  function openResetModal(employee) {
    setResetTarget(employee);
    setNewPassword('');
    setConfirmPassword('');
    setShowResetPassword(false);
    setResetError('');
    setSuccessMessage('');
  }

  function closeResetModal() {
    if (isResetting) return;
    setResetTarget(null);
    setNewPassword('');
    setConfirmPassword('');
    setShowResetPassword(false);
    setResetError('');
  }

  async function handleResetSubmit(event) {
    event.preventDefault();
    if (isResetting || !resetTarget) {
      return;
    }

    if (!newPassword) {
      setResetError('New password is required.');
      return;
    }
    if (newPassword.length < 8) {
      setResetError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setResetError('');
    setIsResetting(true);

    try {
      const targetEmployee = resetTarget;
      const response = await resetEmployeePasswordRequest(targetEmployee.id, newPassword);
      setResetTarget(null);
      setNewPassword('');
      setConfirmPassword('');
      setShowResetPassword(false);
      setSuccessMessage(
        response.data?.message
          ? `${response.data.message} for ${targetEmployee.name} (${targetEmployee.email}).`
          : `Password reset successfully for ${targetEmployee.name}.`
      );
    } catch (err) {
      setResetError(
        err.response?.data?.message || 'Unable to reset password. Please try again.'
      );
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <section className="panel-card" aria-labelledby="employees-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Admin Management</span>
          <h1 id="employees-heading" className="auth-title">
            Employees
          </h1>
          <p className="auth-subtitle">
            Create employee accounts, update details, and manage active status.
          </p>
        </div>

        <button
          type="button"
          className="primary-btn compact-btn"
          onClick={formMode === 'add' ? closeForm : openAddForm}
        >
          {formMode === 'add' ? 'Close Form' : '+ Add Employee'}
        </button>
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

      {formMode && (
        <form className="employee-form-card" onSubmit={handleFormSubmit} noValidate>
          <div className="employee-form-header">
            <h2>{formMode === 'add' ? 'Add New Employee' : 'Edit Employee'}</h2>
            <button
              type="button"
              className="text-btn"
              onClick={closeForm}
              disabled={isSaving}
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
              <label htmlFor="emp-name">Full name</label>
              <input
                id="emp-name"
                type="text"
                placeholder="Jane Doe"
                value={formData.name}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, name: e.target.value }));
                  if (formError) setFormError('');
                }}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="emp-email">Email address</label>
              <input
                id="emp-email"
                type="email"
                placeholder="jane@company.com"
                value={formData.email}
                onChange={(e) => {
                  setFormData((prev) => ({ ...prev, email: e.target.value }));
                  if (formError) setFormError('');
                }}
                disabled={isSaving}
                required
              />
            </div>

            {formMode === 'add' && (
              <div className="form-field">
                <label htmlFor="emp-password">Initial password</label>
                <div className="password-input-wrap">
                  <input
                    id="emp-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimum 6 characters"
                    value={formData.password}
                    onChange={(e) => {
                      setFormData((prev) => ({ ...prev, password: e.target.value }));
                      if (formError) setFormError('');
                    }}
                    disabled={isSaving}
                    required
                  />
                  <button
                    type="button"
                    className="toggle-password-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isSaving}
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="emp-department">Department</label>
              <input
                id="emp-department"
                type="text"
                placeholder="Engineering, Support, QA..."
                value={formData.department}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, department: e.target.value }))
                }
                disabled={isSaving}
              />
            </div>
          </div>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={formData.isActive}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, isActive: e.target.checked }))
              }
              disabled={isSaving}
            />
            <span>Account is active (employee can sign in)</span>
          </label>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isSaving}>
              {isSaving
                ? 'Saving...'
                : formMode === 'add'
                  ? 'Create Employee'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <input
          type="search"
          className="toolbar-search"
          aria-label="Search employees by name or email"
          placeholder="Search by name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <select
          className="toolbar-select"
          aria-label="Filter employees by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
      </div>

      {isLoading ? (
        <p className="empty-state">Loading employees...</p>
      ) : employees.length === 0 ? (
        <p className="empty-state">No employees match your current filter.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Department</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((employee) => (
                <tr key={employee.id}>
                  <td>{employee.name}</td>
                  <td>{employee.email}</td>
                  <td>{employee.department || '—'}</td>
                  <td>
                    <span
                      className={`status-pill ${
                        employee.isActive ? 'status-pill-active' : 'status-pill-inactive'
                      }`}
                    >
                      {employee.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <button
                        type="button"
                        className="table-btn"
                        onClick={() => openEditForm(employee)}
                        disabled={togglingId === employee.id}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="table-btn"
                        onClick={() => openResetModal(employee)}
                        disabled={togglingId === employee.id}
                      >
                        Reset Password
                      </button>
                      <button
                        type="button"
                        className={`table-btn ${
                          employee.isActive ? 'table-btn-warn' : 'table-btn-ok'
                        }`}
                        onClick={() => handleToggleStatus(employee)}
                        disabled={togglingId === employee.id}
                      >
                        {togglingId === employee.id
                          ? 'Updating...'
                          : employee.isActive
                            ? 'Deactivate'
                            : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {resetTarget && (
        <div className="modal-backdrop" role="presentation" onClick={closeResetModal}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-password-heading"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="employee-form-header">
              <h2 id="reset-password-heading">Reset Employee Password</h2>
              <button
                type="button"
                className="text-btn"
                onClick={closeResetModal}
                disabled={isResetting}
              >
                Cancel
              </button>
            </div>

            <p className="modal-subtitle">
              Set a new password for <strong>{resetTarget.name}</strong> ({resetTarget.email}).
            </p>

            {resetError && (
              <div className="auth-alert" role="alert">
                {resetError}
              </div>
            )}

            <form className="auth-form" onSubmit={handleResetSubmit} noValidate>
              <div className="form-field">
                <label htmlFor="reset-new-password">New Password</label>
                <div className="password-input-wrap">
                  <input
                    id="reset-new-password"
                    type={showResetPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (resetError) setResetError('');
                    }}
                    disabled={isResetting}
                    required
                  />
                  <button
                    type="button"
                    className="toggle-password-btn"
                    onClick={() => setShowResetPassword((prev) => !prev)}
                    disabled={isResetting}
                  >
                    {showResetPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="reset-confirm-password">Confirm New Password</label>
                <input
                  id="reset-confirm-password"
                  type={showResetPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (resetError) setResetError('');
                  }}
                  disabled={isResetting}
                  required
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="table-btn"
                  onClick={closeResetModal}
                  disabled={isResetting}
                >
                  Cancel
                </button>
                <button type="submit" className="primary-btn compact-btn" disabled={isResetting}>
                  {isResetting ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default EmployeesPage;
