import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { createMonitoringSocket } from '../services/socket';

export function useAdminMonitoringSocket({ onSnapshot, onStatusUpdated, onReconnectRefresh } = {}) {
  const { user, isAuthenticated } = useAuth();
  const isAdmin = Boolean(isAuthenticated && user?.role === 'admin');

  const [connectionStatus, setConnectionStatus] = useState(
    isAdmin ? 'connecting' : 'disconnected'
  );
  const [lastEventAt, setLastEventAt] = useState(null);

  const onSnapshotRef = useRef(onSnapshot);
  const onStatusUpdatedRef = useRef(onStatusUpdated);
  const onReconnectRefreshRef = useRef(onReconnectRefresh);

  useEffect(() => {
    onSnapshotRef.current = onSnapshot;
    onStatusUpdatedRef.current = onStatusUpdated;
    onReconnectRefreshRef.current = onReconnectRefresh;
  }, [onSnapshot, onStatusUpdated, onReconnectRefresh]);

  useEffect(() => {
    if (!isAdmin) {
      return undefined;
    }

    const socket = createMonitoringSocket();

    const handleConnect = () => {
      setConnectionStatus('connected');
      onReconnectRefreshRef.current?.();
    };

    const handleDisconnect = () => {
      setConnectionStatus('disconnected');
    };

    const handleConnectError = () => {
      setConnectionStatus('error');
    };

    const handleReconnectAttempt = () => {
      setConnectionStatus('reconnecting');
    };

    const handleSnapshot = (payload) => {
      setLastEventAt(payload?.generatedAt || new Date().toISOString());
      onSnapshotRef.current?.(payload);
    };

    const handleStatusUpdated = (payload) => {
      setLastEventAt(payload?.timestamp || new Date().toISOString());
      onStatusUpdatedRef.current?.(payload);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.on('monitoring:snapshot', handleSnapshot);
    socket.on('monitoring:status_updated', handleStatusUpdated);

    socket.connect();

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.off('monitoring:snapshot', handleSnapshot);
      socket.off('monitoring:status_updated', handleStatusUpdated);
      socket.disconnect();
    };
  }, [isAdmin]);

  // Fallback periodic polling ONLY when socket is not actively connected.
  useEffect(() => {
    if (!isAdmin || connectionStatus === 'connected') {
      return undefined;
    }

    const fallbackId = setInterval(() => {
      onReconnectRefreshRef.current?.();
    }, 30000);

    return () => clearInterval(fallbackId);
  }, [isAdmin, connectionStatus]);

  return {
    connectionStatus: isAdmin ? connectionStatus : 'disconnected',
    lastEventAt,
  };
}
