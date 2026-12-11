import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../hooks/useNotifications';
import {
  formatNotificationTime,
  getNotificationTargetRoute,
} from '../utils/notificationLinks';

function NotificationBell() {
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

  const [isOpen, setIsOpen] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    function handleClickOutside(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    setActionError('');
    if (nextOpen) {
      fetchNotifications({ limit: 50 });
    }
  };

  const handleMarkAll = async () => {
    setMarkingAll(true);
    setActionError('');
    try {
      await markAllAsRead();
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to mark notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleItemClick = async (notification) => {
    setActionError('');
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

    const targetRoute = getNotificationTargetRoute(notification, user?.role);
    if (targetRoute) {
      setIsOpen(false);
      navigate(targetRoute);
    }
  };

  const recentNotifications = notifications.slice(0, 8);

  return (
    <div className="notification-bell-wrap" ref={containerRef}>
      <button
        type="button"
        className="notification-bell-btn"
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={isOpen}
        onClick={handleToggle}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="notification-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown" role="dialog" aria-label="Recent notifications">
          <div className="notification-dropdown-header">
            <div>
              <strong>Notifications</strong>
              <span className="notification-sync-label">
                {socketConnected ? 'Live' : 'Auto-sync'}
              </span>
            </div>
            <div className="notification-header-actions">
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="text-btn"
                  onClick={handleMarkAll}
                  disabled={markingAll}
                >
                  {markingAll ? 'Updating...' : 'Mark all read'}
                </button>
              )}
              <Link
                to="/notifications"
                className="text-btn"
                onClick={() => setIsOpen(false)}
              >
                View all
              </Link>
            </div>
          </div>

          {(error || actionError) && (
            <div className="notification-error">{actionError || error}</div>
          )}

          {isLoading && notifications.length === 0 ? (
            <p className="notification-empty">Loading notifications...</p>
          ) : recentNotifications.length === 0 ? (
            <p className="notification-empty">You have no notifications yet.</p>
          ) : (
            <ul className="notification-list">
              {recentNotifications.map((item) => {
                const targetRoute = getNotificationTargetRoute(item, user?.role);
                return (
                  <li
                    key={item.id}
                    className={`notification-item${item.isRead ? '' : ' notification-item-unread'}`}
                  >
                    <button
                      type="button"
                      className="notification-item-btn"
                      onClick={() => handleItemClick(item)}
                      disabled={busyId === item.id}
                    >
                      <div className="notification-item-top">
                        <span className="notification-item-title">{item.title}</span>
                        {!item.isRead && (
                          <span className="notification-unread-dot" aria-label="Unread" />
                        )}
                      </div>
                      <p className="notification-item-msg">{item.message}</p>
                      <div className="notification-item-meta">
                        <span>{formatNotificationTime(item.createdAt)}</span>
                        {targetRoute && <span className="notification-link-hint">Open &rarr;</span>}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
