import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../hooks/useNotifications';
import {
  formatNotificationTime,
  getNotificationTargetRoute,
} from '../utils/notificationLinks';

function NotificationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    notifications,
    unreadCount,
    isLoading,
    error,
    socketConnected,
    fetchNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unread' | 'read'
  const [busyId, setBusyId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const handleRefresh = () => {
    setActionError('');
    setSuccessMessage('');
    fetchNotifications({ limit: 100 });
  };

  const handleMarkRead = async (notification) => {
    setBusyId(notification.id);
    setActionError('');
    setSuccessMessage('');
    try {
      await markAsRead(notification.id);
      setSuccessMessage('Notification marked as read.');
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to mark notification as read.');
    } finally {
      setBusyId('');
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setActionError('');
    setSuccessMessage('');
    try {
      await markAllAsRead();
      setSuccessMessage('All notifications marked as read.');
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenRelated = async (notification) => {
    const targetRoute = getNotificationTargetRoute(notification, user?.role);
    if (!notification.isRead) {
      setBusyId(notification.id);
      try {
        await markAsRead(notification.id);
      } catch (err) {
        setActionError(err.response?.data?.message || 'Failed to update notification.');
      } finally {
        setBusyId('');
      }
    }
    if (targetRoute) {
      navigate(targetRoute);
    }
  };

  const filteredNotifications = notifications.filter((item) => {
    if (statusFilter === 'unread') return !item.isRead;
    if (statusFilter === 'read') return item.isRead;
    return true;
  });

  return (
    <section className="panel-card" aria-labelledby="notifications-heading">
      <div className="panel-header">
        <div>
          <span className="auth-badge">Alerts &amp; Updates</span>
          <h1 id="notifications-heading" className="auth-title">
            Notifications
          </h1>
          <p className="auth-subtitle">
            Stay up to date on tasks, leave decisions, work logs, and requests.
          </p>
        </div>

        <div className="table-actions">
          <span
            className={`live-indicator ${
              socketConnected ? 'live-indicator-connected' : 'live-indicator-offline'
            }`}
          >
            <span className="live-dot" aria-hidden="true" />
            <span>{socketConnected ? 'Live Alerts Connected' : 'Periodic Sync Fallback'}</span>
          </span>
          <button
            type="button"
            className="secondary-btn compact-btn"
            onClick={handleRefresh}
            disabled={isLoading || markingAll}
          >
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              className="primary-btn compact-btn"
              onClick={handleMarkAllRead}
              disabled={markingAll || isLoading}
            >
              {markingAll ? 'Updating...' : `Mark All Read (${unreadCount})`}
            </button>
          )}
        </div>
      </div>

      {successMessage && (
        <div className="status-banner status-banner-success" role="status">
          {successMessage}
        </div>
      )}

      {(error || actionError) && (
        <div className="auth-alert" role="alert">
          {actionError || error}
        </div>
      )}

      <div className="toolbar">
        <select
          className="toolbar-select"
          aria-label="Filter notifications by read status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All notifications ({notifications.length})</option>
          <option value="unread">Unread ({unreadCount})</option>
          <option value="read">Read ({Math.max(0, notifications.length - unreadCount)})</option>
        </select>
      </div>

      {isLoading && notifications.length === 0 ? (
        <p className="empty-state">Loading notifications...</p>
      ) : filteredNotifications.length === 0 ? (
        <p className="empty-state">
          {statusFilter === 'unread'
            ? 'You have no unread notifications.'
            : 'No notifications to display.'}
        </p>
      ) : (
        <div className="task-card-list">
          {filteredNotifications.map((item) => {
            const targetRoute = getNotificationTargetRoute(item, user?.role);
            const isItemBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className={`task-item-card${item.isRead ? '' : ' notification-card-unread'}`}
              >
                <div className="task-item-top">
                  <div>
                    <h2 className="task-item-title">{item.title}</h2>
                    <p className="task-item-meta">{formatNotificationTime(item.createdAt)}</p>
                  </div>
                  <div className="task-item-badges">
                    <span
                      className={`status-pill ${
                        item.isRead ? 'status-pill-idle' : 'status-pill-active'
                      }`}
                    >
                      {item.isRead ? 'Read' : 'Unread'}
                    </span>
                  </div>
                </div>

                <p className="task-item-description">{item.message}</p>

                <div className="task-item-actions">
                  {!item.isRead && (
                    <button
                      type="button"
                      className="table-btn"
                      onClick={() => handleMarkRead(item)}
                      disabled={isItemBusy || markingAll}
                    >
                      {isItemBusy ? 'Updating...' : 'Mark as Read'}
                    </button>
                  )}

                  {targetRoute && (
                    <button
                      type="button"
                      className="table-btn table-btn-ok"
                      onClick={() => handleOpenRelated(item)}
                      disabled={isItemBusy}
                    >
                      View Related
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

export default NotificationsPage;
