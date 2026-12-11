import { useCallback, useEffect, useState } from 'react';
import {
  createTaskRequest,
  getAttachmentFullUrl,
  getEmployeesRequest,
  getTasksRequest,
  updateTaskRequest,
} from '../services/api';

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

const INITIAL_FORM = {
  title: '',
  description: '',
  assignedEmployee: '',
  priority: 'medium',
  deadline: '',
  status: 'pending',
  removeAttachment: false,
};

function formatTaskStatusLabel(status) {
  if (status === 'pending' || status === 'assigned') return 'Pending';
  if (status === 'in-progress') return 'In Progress';
  if (status === 'completed') return 'Completed';
  return status || 'Pending';
}

function formatDateDisplay(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

function toDateInputValue(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function AdminTasksPage() {
  const [tasks, setTasks] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [employeeFilter, setEmployeeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [formMode, setFormMode] = useState(null); // null | 'add' | 'edit'
  const [editingTask, setEditingTask] = useState(null);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [selectedFile, setSelectedFile] = useState(null);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const loadData = useCallback(async (empId, statusVal, priorityVal) => {
    setIsLoading(true);
    setPageError('');
    try {
      const params = {};
      if (empId) params.employeeId = empId;
      if (statusVal !== 'all') params.status = statusVal;
      if (priorityVal !== 'all') params.priority = priorityVal;

      const [tasksRes, empRes] = await Promise.all([
        getTasksRequest(params),
        getEmployeesRequest({ status: 'active' }),
      ]);
      setTasks(tasksRes.data?.tasks ?? []);
      setEmployees(empRes.data?.employees ?? []);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load tasks.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    async function fetchInitialData() {
      try {
        const params = {};
        if (employeeFilter) params.employeeId = employeeFilter;
        if (statusFilter !== 'all') params.status = statusFilter;
        if (priorityFilter !== 'all') params.priority = priorityFilter;

        const [tasksRes, empRes] = await Promise.all([
          getTasksRequest(params),
          getEmployeesRequest({ status: 'active' }),
        ]);
        if (ignore) return;
        setTasks(tasksRes.data?.tasks ?? []);
        setEmployees(empRes.data?.employees ?? []);
        setPageError('');
      } catch (err) {
        if (!ignore) {
          setPageError(err.response?.data?.message || 'Failed to load tasks.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchInitialData();
    return () => {
      ignore = true;
    };
  }, [employeeFilter, statusFilter, priorityFilter]);

  function openAddForm() {
    setFormMode('add');
    setEditingTask(null);
    setFormData({
      ...INITIAL_FORM,
      assignedEmployee: employees[0]?.id || '',
    });
    setSelectedFile(null);
    setFormError('');
    setSuccessMessage('');
  }

  function openEditForm(task) {
    setFormMode('edit');
    setEditingTask(task);
    setFormData({
      title: task.title || '',
      description: task.description || '',
      assignedEmployee: task.assignedEmployee?.id || '',
      priority: task.priority || 'medium',
      deadline: toDateInputValue(task.deadline),
      status: task.status === 'assigned' ? 'pending' : task.status || 'pending',
      removeAttachment: false,
    });
    setSelectedFile(null);
    setFormError('');
    setSuccessMessage('');
  }

  function closeForm() {
    setFormMode(null);
    setEditingTask(null);
    setFormData(INITIAL_FORM);
    setSelectedFile(null);
    setFormError('');
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      setFormError('Only JPEG, PNG, WEBP, and GIF image files are allowed.');
      event.target.value = '';
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_IMAGE_SIZE_BYTES) {
      setFormError('Attachment image must be 5MB or smaller.');
      event.target.value = '';
      setSelectedFile(null);
      return;
    }
    setFormError('');
    setSelectedFile(file);
  }

  function validateForm() {
    if (formData.title.trim().length < 3) {
      return 'Title must be at least 3 characters.';
    }
    if (formData.description.trim().length < 5) {
      return 'Description must be at least 5 characters.';
    }
    if (!formData.assignedEmployee) {
      return 'Please select an active employee.';
    }
    if (!formData.deadline) {
      return 'Please select a deadline date.';
    }
    return '';
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSaving) return;

    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormError('');
    setSuccessMessage('');
    setIsSaving(true);

    try {
      const payload = new FormData();
      payload.append('title', formData.title.trim());
      payload.append('description', formData.description.trim());
      payload.append('assignedEmployee', formData.assignedEmployee);
      payload.append('priority', formData.priority);
      payload.append('deadline', formData.deadline);
      if (formMode === 'edit') {
        payload.append('status', formData.status);
        if (formData.removeAttachment && !selectedFile) {
          payload.append('removeAttachment', 'true');
        }
      }
      if (selectedFile) {
        payload.append('attachment', selectedFile);
      }

      if (formMode === 'add') {
        const res = await createTaskRequest(payload);
        setSuccessMessage(res.data?.message || 'Task created and assigned successfully.');
      } else if (formMode === 'edit' && editingTask) {
        const res = await updateTaskRequest(editingTask.id, payload);
        setSuccessMessage(res.data?.message || 'Task updated successfully.');
      }

      closeForm();
      await loadData(employeeFilter, statusFilter, priorityFilter);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Unable to save task. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="panel-card" aria-labelledby="admin-tasks-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Admin Management</span>
          <h1 id="admin-tasks-heading" className="auth-title">
            Task Assignment
          </h1>
          <p className="auth-subtitle">
            Assign tasks to active employees with priority, deadline, and optional image attachments.
          </p>
        </div>

        <button
          type="button"
          className="primary-btn compact-btn"
          onClick={formMode === 'add' ? closeForm : openAddForm}
        >
          {formMode === 'add' ? 'Close Form' : '+ Assign Task'}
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
        <form className="employee-form-card" onSubmit={handleSubmit} noValidate>
          <div className="employee-form-header">
            <h2>{formMode === 'add' ? 'Create & Assign Task' : 'Edit Task'}</h2>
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
              <label htmlFor="task-title">Title</label>
              <input
                id="task-title"
                type="text"
                placeholder="Prepare weekly compliance summary"
                value={formData.title}
                onChange={(e) => setFormData((p) => ({ ...p, title: e.target.value }))}
                disabled={isSaving}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="task-employee">Assign to Employee</label>
              <select
                id="task-employee"
                className="form-select"
                value={formData.assignedEmployee}
                onChange={(e) => setFormData((p) => ({ ...p, assignedEmployee: e.target.value }))}
                disabled={isSaving}
                required
              >
                <option value="">Select active employee</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.email})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="task-priority">Priority</label>
              <select
                id="task-priority"
                className="form-select"
                value={formData.priority}
                onChange={(e) => setFormData((p) => ({ ...p, priority: e.target.value }))}
                disabled={isSaving}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="task-deadline">Deadline</label>
              <input
                id="task-deadline"
                type="date"
                value={formData.deadline}
                onChange={(e) => setFormData((p) => ({ ...p, deadline: e.target.value }))}
                disabled={isSaving}
                required
              />
            </div>

            {formMode === 'edit' && (
              <div className="form-field">
                <label htmlFor="task-status">Status</label>
                <select
                  id="task-status"
                  className="form-select"
                  value={formData.status}
                  onChange={(e) => setFormData((p) => ({ ...p, status: e.target.value }))}
                  disabled={isSaving}
                >
                  <option value="pending">Pending</option>
                  <option value="in-progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            )}

            <div className="form-field">
              <label htmlFor="task-attachment">Image Attachment (optional, max 5MB)</label>
              <input
                id="task-attachment"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleFileChange}
                disabled={isSaving}
              />
              {formMode === 'edit' && editingTask?.attachment && !selectedFile && (
                <label className="checkbox-field">
                  <input
                    type="checkbox"
                    checked={formData.removeAttachment}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, removeAttachment: e.target.checked }))
                    }
                    disabled={isSaving}
                  />
                  <span>Remove existing attachment ({editingTask.attachment.originalName})</span>
                </label>
              )}
            </div>
          </div>

          <div className="form-field form-field-spaced">
            <label htmlFor="task-description">Description</label>
            <textarea
              id="task-description"
              className="form-textarea"
              rows={3}
              placeholder="Describe the task deliverables and instructions..."
              value={formData.description}
              onChange={(e) => setFormData((p) => ({ ...p, description: e.target.value }))}
              disabled={isSaving}
              required
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-btn compact-btn" disabled={isSaving}>
              {isSaving ? 'Saving...' : formMode === 'add' ? 'Assign Task' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter by employee"
          value={employeeFilter}
          onChange={(e) => setEmployeeFilter(e.target.value)}
        >
          <option value="">All employees</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}
            </option>
          ))}
        </select>

        <select
          className="toolbar-select"
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="in-progress">In Progress</option>
          <option value="completed">Completed</option>
        </select>

        <select
          className="toolbar-select"
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="all">All priorities</option>
          <option value="high">High priority</option>
          <option value="medium">Medium priority</option>
          <option value="low">Low priority</option>
        </select>
      </div>

      {isLoading ? (
        <p className="empty-state">Loading tasks...</p>
      ) : tasks.length === 0 ? (
        <p className="empty-state">No tasks match your current filter.</p>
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
                <th>Attachment</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td>
                    <div className="task-cell-title">{task.title}</div>
                    <div className="task-cell-desc">{task.description}</div>
                  </td>
                  <td>{task.assignedEmployee?.name || '—'}</td>
                  <td>
                    <span className={`priority-pill priority-${task.priority}`}>
                      {task.priority}
                    </span>
                  </td>
                  <td>{formatDateDisplay(task.deadline)}</td>
                  <td>
                    <span className={`task-status-pill task-status-${task.status}`}>
                      {formatTaskStatusLabel(task.status)}
                    </span>
                  </td>
                  <td>
                    {task.attachment ? (
                      <a
                        href={getAttachmentFullUrl(task.attachment.url)}
                        target="_blank"
                        rel="noreferrer"
                        className="attachment-link"
                      >
                        View image
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="table-btn"
                      onClick={() => openEditForm(task)}
                    >
                      Edit
                    </button>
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

export default AdminTasksPage;
