import { useCallback, useEffect, useState } from 'react';
import {
  getAttachmentFullUrl,
  getMyTasksRequest,
  updateMyTaskStatusRequest,
} from '../services/api';

function formatDateDisplay(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString();
}

function EmployeeTasksPage() {
  const [tasks, setTasks] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const loadMyTasks = useCallback(async (statusVal, priorityVal) => {
    setIsLoading(true);
    setError('');
    try {
      const params = {};
      if (statusVal !== 'all') params.status = statusVal;
      if (priorityVal !== 'all') params.priority = priorityVal;
      const res = await getMyTasksRequest(params);
      setTasks(res.data?.tasks ?? []);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load your assigned tasks.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;

    async function fetchMyTasks() {
      try {
        const params = {};
        if (statusFilter !== 'all') params.status = statusFilter;
        if (priorityFilter !== 'all') params.priority = priorityFilter;
        const res = await getMyTasksRequest(params);
        if (ignore) return;
        setTasks(res.data?.tasks ?? []);
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load your assigned tasks.');
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    fetchMyTasks();
    return () => {
      ignore = true;
    };
  }, [statusFilter, priorityFilter]);

  async function handleStatusUpdate(taskId, nextStatus) {
    if (updatingId) return;
    setUpdatingId(taskId);
    setError('');
    setSuccessMessage('');

    try {
      const res = await updateMyTaskStatusRequest(taskId, nextStatus);
      setSuccessMessage(res.data?.message || 'Task status updated.');
      await loadMyTasks(statusFilter, priorityFilter);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to update task status.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section className="panel-card" aria-labelledby="employee-tasks-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">My Tasks</span>
          <h1 id="employee-tasks-heading" className="auth-title">
            Assigned Tasks
          </h1>
          <p className="auth-subtitle">
            View tasks assigned to you and update your progress status.
          </p>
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

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter my tasks by status"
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
          aria-label="Filter my tasks by priority"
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
        <p className="empty-state">Loading your tasks...</p>
      ) : tasks.length === 0 ? (
        <p className="empty-state">No assigned tasks found.</p>
      ) : (
        <div className="task-card-list">
          {tasks.map((task) => {
            const isUpdating = updatingId === task.id;
            return (
              <article key={task.id} className="task-item-card">
                <div className="task-item-top">
                  <div>
                    <h2 className="task-item-title">{task.title}</h2>
                    <p className="task-item-meta">
                      Assigned by {task.assignedBy?.name || 'Admin'} &middot; Deadline:{' '}
                      {formatDateDisplay(task.deadline)}
                    </p>
                  </div>
                  <div className="task-item-badges">
                    <span className={`priority-pill priority-${task.priority}`}>
                      {task.priority}
                    </span>
                    <span className={`task-status-pill task-status-${task.status}`}>
                      {task.status === 'pending' || task.status === 'assigned'
                        ? 'Pending'
                        : task.status === 'in-progress'
                          ? 'In Progress'
                          : task.status === 'completed'
                            ? 'Completed'
                            : task.status}
                    </span>
                  </div>
                </div>

                <p className="task-item-description">{task.description}</p>

                {task.attachment && (
                  <div className="task-attachment-box">
                    <a
                      href={getAttachmentFullUrl(task.attachment.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="attachment-link"
                    >
                      <img
                        src={getAttachmentFullUrl(task.attachment.url)}
                        alt={task.attachment.originalName || 'Task attachment'}
                        className="task-attachment-preview"
                      />
                    </a>
                    <span className="task-attachment-name">
                      {task.attachment.originalName}
                    </span>
                  </div>
                )}

                <div className="task-item-actions">
                  {(task.status === 'pending' || task.status === 'assigned') && (
                    <button
                      type="button"
                      className="table-btn"
                      onClick={() => handleStatusUpdate(task.id, 'in-progress')}
                      disabled={isUpdating}
                    >
                      {isUpdating ? 'Updating...' : 'Start Task'}
                    </button>
                  )}

                  {task.status !== 'completed' && (
                    <button
                      type="button"
                      className="table-btn table-btn-ok"
                      onClick={() => handleStatusUpdate(task.id, 'completed')}
                      disabled={isUpdating}
                    >
                      {isUpdating ? 'Updating...' : 'Mark Completed'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default EmployeeTasksPage;
