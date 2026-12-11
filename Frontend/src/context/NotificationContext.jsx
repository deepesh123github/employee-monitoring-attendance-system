import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { NotificationContext } from '../hooks/useNotifications';
import {
  getMyNotificationsRequest,
  getUnreadNotificationCountRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
} from '../services/api';
import { createNotificationsSocket } from '../services/socket';

export function NotificationProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const userId = user?.id || '';

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);

  const fetchNotifications = useCallback(async (params = {}) => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const res = await getMyNotificationsRequest(params);
      setNotifications(res.data?.notifications ?? []);
      setUnreadCount(res.data?.unreadCount ?? 0);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load notifications.');
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  const fetchUnreadCount = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await getUnreadNotificationCountRequest();
      setUnreadCount(res.data?.unreadCount ?? 0);
    } catch {
      // Unread polling stays non-intrusive; explicit fetch surfaces errors.
    }
  }, [userId]);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      return undefined;
    }

    let ignore = false;

    async function loadInitial() {
      try {
        const res = await getMyNotificationsRequest({ limit: 50 });
        if (ignore) return;
        setNotifications(res.data?.notifications ?? []);
        setUnreadCount(res.data?.unreadCount ?? 0);
        setError('');
      } catch (err) {
        if (!ignore) {
          setError(err.response?.data?.message || 'Unable to load notifications.');
        }
      }
    }

    loadInitial();

    const socket = createNotificationsSocket();

    const handleConnect = () => {
      if (ignore) return;
      setSocketConnected(true);
      loadInitial();
    };

    const handleDisconnect = () => {
      if (!ignore) setSocketConnected(false);
    };

    const handleConnectError = () => {
      if (!ignore) setSocketConnected(false);
    };

    const handleUnreadCount = (payload) => {
      if (ignore) return;
      if (typeof payload?.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
    };

    const handleNewNotification = (payload) => {
      if (ignore) return;
      const incoming = payload?.notification;
      if (incoming?.id) {
        setNotifications((prev) => {
          if (prev.some((item) => item.id === incoming.id)) {
            return prev;
          }
          return [incoming, ...prev];
        });
      }
      if (typeof payload?.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
    };

    const handleReadUpdated = (payload) => {
      if (ignore) return;
      if (payload?.allRead) {
        setNotifications((prev) =>
          prev.map((item) => ({
            ...item,
            isRead: true,
            readAt: item.readAt || new Date().toISOString(),
          }))
        );
      } else if (payload?.notificationId) {
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === payload.notificationId
              ? { ...item, isRead: true, readAt: item.readAt || new Date().toISOString() }
              : item
          )
        );
      }
      if (typeof payload?.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('notification:unread_count', handleUnreadCount);
    socket.on('notification:new', handleNewNotification);
    socket.on('notification:read_updated', handleReadUpdated);

    socket.connect();

    return () => {
      ignore = true;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('notification:unread_count', handleUnreadCount);
      socket.off('notification:new', handleNewNotification);
      socket.off('notification:read_updated', handleReadUpdated);
      socket.disconnect();
    };
  }, [isAuthenticated, userId]);

  // Fallback polling only when socket is not connected.
  useEffect(() => {
    if (!isAuthenticated || !userId || socketConnected) {
      return undefined;
    }

    const pollId = setInterval(() => {
      fetchUnreadCount();
    }, 30000);

    return () => clearInterval(pollId);
  }, [isAuthenticated, userId, socketConnected, fetchUnreadCount]);

  const markAsRead = useCallback(async (notificationId) => {
    const res = await markNotificationReadRequest(notificationId);
    const updated = res.data?.notification;
    if (updated?.id) {
      setNotifications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    }
    if (typeof res.data?.unreadCount === 'number') {
      setUnreadCount(res.data.unreadCount);
    }
    return updated;
  }, []);

  const markAllAsRead = useCallback(async () => {
    await markAllNotificationsReadRequest();
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((item) => ({ ...item, isRead: true, readAt: item.readAt || nowIso }))
    );
    setUnreadCount(0);
  }, []);

  const activeNotifications = isAuthenticated && userId ? notifications : [];
  const activeUnreadCount = isAuthenticated && userId ? unreadCount : 0;

  return (
    <NotificationContext.Provider
      value={{
        notifications: activeNotifications,
        unreadCount: activeUnreadCount,
        isLoading,
        error,
        socketConnected: isAuthenticated && userId ? socketConnected : false,
        fetchNotifications,
        markAsRead,
        markAllAsRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}
