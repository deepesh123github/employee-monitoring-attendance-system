import { io } from 'socket.io-client';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';
const SOCKET_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

export function createMonitoringSocket() {
  return io(SOCKET_ORIGIN, {
    withCredentials: true,
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
  });
}

export function createNotificationsSocket() {
  return io(`${SOCKET_ORIGIN}/notifications`, {
    withCredentials: true,
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
  });
}
