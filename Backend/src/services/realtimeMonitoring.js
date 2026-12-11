const { Server } = require('socket.io');
const BreakSession = require('../models/BreakSession');
const InactivityPeriod = require('../models/InactivityPeriod');
const Notification = require('../models/Notification');
const TaskTimeSession = require('../models/TaskTimeSession');
const User = require('../models/User');
const WorkSession = require('../models/WorkSession');
const { COOKIE_NAME, verifyToken } = require('../utils/token');

const ADMIN_MONITORING_ROOM = 'admin:monitoring';

function getUserNotificationRoom(userId) {
  return `user:${String(userId)}`;
}

const EMPLOYEE_LIVE_STATUS = {
  WORKING: { statusCode: 'working', statusLabel: 'Working' },
  PAUSED_INACTIVITY: {
    statusCode: 'paused_inactivity',
    statusLabel: 'Paused due to inactivity',
  },
  ON_BREAK: { statusCode: 'on_break', statusLabel: 'On break' },
  COMPLETED: { statusCode: 'completed', statusLabel: 'Work session completed' },
  NO_SESSION: { statusCode: 'no_session', statusLabel: 'No active session' },
};

let ioInstance = null;
let notificationsNamespace = null;

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function calculateElapsedSeconds(startTime, endTime) {
  const startMs = new Date(startTime).getTime();
  const endMs = new Date(endTime).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 1000);
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return result;
  }
  for (const pair of cookieHeader.split(';')) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const key = pair.slice(0, eqIndex).trim();
    const rawValue = pair.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

function formatSafeEmployee(userDoc) {
  return {
    id: String(userDoc._id),
    name: userDoc.name,
    email: userDoc.email,
    department: userDoc.department || '',
    role: userDoc.role,
    isActive: Boolean(userDoc.isActive),
  };
}

function buildStatusEntry(employeeDoc, context, now) {
  const empId = String(employeeDoc._id);
  const openSession = context.openSessionByEmp.get(empId) || null;
  const activeBreak = context.activeBreakByEmp.get(empId) || null;
  const activeInactivity = context.activeInactivityByEmp.get(empId) || null;
  const completedSessionToday = context.completedTodayByEmp.get(empId) || null;
  const openTaskTimer = context.openTimerByEmp.get(empId) || null;

  let statusInfo = EMPLOYEE_LIVE_STATUS.NO_SESSION;
  if (openSession) {
    if (activeBreak) {
      statusInfo = EMPLOYEE_LIVE_STATUS.ON_BREAK;
    } else if (openSession.status === 'paused' || activeInactivity) {
      statusInfo = EMPLOYEE_LIVE_STATUS.PAUSED_INACTIVITY;
    } else {
      statusInfo = EMPLOYEE_LIVE_STATUS.WORKING;
    }
  } else if (completedSessionToday) {
    statusInfo = EMPLOYEE_LIVE_STATUS.COMPLETED;
  }

  let taskTimerPayload = null;
  if (openTaskTimer) {
    const baseSeconds = openTaskTimer.accumulatedSeconds || 0;
    const elapsedSeconds =
      openTaskTimer.status === 'active' && openTaskTimer.activeSegmentStart
        ? baseSeconds + calculateElapsedSeconds(openTaskTimer.activeSegmentStart, now)
        : baseSeconds;
    taskTimerPayload = {
      id: String(openTaskTimer._id),
      status: openTaskTimer.status,
      pauseReason: openTaskTimer.pauseReason || null,
      startedAt: openTaskTimer.startedAt,
      elapsedSeconds,
      task:
        openTaskTimer.task && typeof openTaskTimer.task === 'object'
          ? {
              id: String(openTaskTimer.task._id),
              title: openTaskTimer.task.title,
              priority: openTaskTimer.task.priority,
              status: openTaskTimer.task.status,
            }
          : null,
    };
  }

  return {
    employee: formatSafeEmployee(employeeDoc),
    statusCode: statusInfo.statusCode,
    statusLabel: statusInfo.statusLabel,
    activeWorkSession: openSession
      ? {
          id: String(openSession._id),
          date: openSession.date,
          status: openSession.status,
          startTime: openSession.startTime,
        }
      : null,
    activeBreak: activeBreak
      ? {
          id: String(activeBreak._id),
          breakTypeName: activeBreak.breakTypeName,
          startTime: activeBreak.startTime,
        }
      : null,
    lastCompletedSession:
      !openSession && completedSessionToday
        ? {
            id: String(completedSessionToday._id),
            date: completedSessionToday.date,
            endTime: completedSessionToday.endTime,
            durationSeconds: completedSessionToday.durationSeconds || 0,
          }
        : null,
    activeTaskTimer: taskTimerPayload,
    updatedAt: now.toISOString(),
  };
}

async function fetchEmployeeStatusMap(employeeIds = null) {
  const now = new Date();
  const today = getLocalDateString(now);

  const userFilter = { role: 'employee' };
  const empScopeFilter = {};
  if (Array.isArray(employeeIds) && employeeIds.length > 0) {
    userFilter._id = { $in: employeeIds };
    empScopeFilter.employee = { $in: employeeIds };
  }

  const [
    employees,
    openSessions,
    completedSessionsToday,
    activeBreaks,
    activeInactivities,
    openTaskTimers,
  ] = await Promise.all([
    User.find(userFilter).select('name email department role isActive').sort({ name: 1 }),
    WorkSession.find({ ...empScopeFilter, status: { $in: ['active', 'paused'] } }).sort({
      startTime: -1,
    }),
    WorkSession.find({ ...empScopeFilter, date: today, status: 'completed' }).sort({
      endTime: -1,
    }),
    BreakSession.find({ ...empScopeFilter, status: 'active' }).sort({ startTime: -1 }),
    InactivityPeriod.find({ ...empScopeFilter, status: 'active' }).sort({ startTime: -1 }),
    TaskTimeSession.find({ ...empScopeFilter, status: { $in: ['active', 'paused'] } })
      .populate('task', 'title priority status')
      .sort({ startedAt: -1 }),
  ]);

  const context = {
    openSessionByEmp: new Map(),
    completedTodayByEmp: new Map(),
    activeBreakByEmp: new Map(),
    activeInactivityByEmp: new Map(),
    openTimerByEmp: new Map(),
  };

  for (const s of openSessions) {
    const k = String(s.employee);
    if (!context.openSessionByEmp.has(k)) context.openSessionByEmp.set(k, s);
  }
  for (const s of completedSessionsToday) {
    const k = String(s.employee);
    if (!context.completedTodayByEmp.has(k)) context.completedTodayByEmp.set(k, s);
  }
  for (const b of activeBreaks) {
    const k = String(b.employee);
    if (!context.activeBreakByEmp.has(k)) context.activeBreakByEmp.set(k, b);
  }
  for (const i of activeInactivities) {
    const k = String(i.employee);
    if (!context.activeInactivityByEmp.has(k)) context.activeInactivityByEmp.set(k, i);
  }
  for (const t of openTaskTimers) {
    const k = String(t.employee);
    if (!context.openTimerByEmp.has(k)) context.openTimerByEmp.set(k, t);
  }

  const list = employees.map((emp) => buildStatusEntry(emp, context, now));
  return {
    generatedAt: now.toISOString(),
    employees: list,
  };
}

async function getAllEmployeesLiveStatus() {
  return fetchEmployeeStatusMap(null);
}

async function getEmployeeLiveStatus(employeeId) {
  if (!employeeId) return null;
  const result = await fetchEmployeeStatusMap([employeeId]);
  return result.employees[0] || null;
}

async function authenticateSocketUser(socket) {
  const cookies = parseCookies(socket.handshake.headers?.cookie);
  const token = cookies[COOKIE_NAME];

  if (!token) {
    throw new Error('Authentication required');
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch {
    throw new Error('Invalid or expired authentication token');
  }

  if (!decoded || !decoded.id) {
    throw new Error('Invalid authentication token');
  }

  const user = await User.findById(decoded.id).select('_id name email role isActive department');
  if (!user) {
    throw new Error('Authentication required');
  }

  if (!user.isActive) {
    throw new Error('Account is inactive. Please contact an administrator.');
  }

  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department || '',
  };
}

function initRealtimeServer(httpServer, allowedOrigins = ['http://localhost:5173']) {
  if (ioInstance) {
    return ioInstance;
  }

  const io = new Server(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    },
  });

  // Authenticate every default-namespace socket via the existing HttpOnly JWT cookie and restrict monitoring to active Admins.
  io.use(async (socket, next) => {
    try {
      const user = await authenticateSocketUser(socket);
      if (user.role !== 'admin') {
        return next(new Error('Access denied: Admin role required'));
      }
      socket.data.user = user;
      return next();
    } catch (err) {
      return next(new Error(err.message || 'Socket authentication failed'));
    }
  });

  io.on('connection', async (socket) => {
    // Re-verify authenticated Admin role before joining the Admin monitoring room.
    if (socket.data.user?.role !== 'admin') {
      socket.disconnect(true);
      return;
    }

    socket.join(ADMIN_MONITORING_ROOM);

    try {
      const snapshot = await getAllEmployeesLiveStatus();
      socket.emit('monitoring:snapshot', snapshot);
    } catch (err) {
      console.error('Failed to emit initial monitoring snapshot:', err.message);
    }

    socket.on('monitoring:request_snapshot', async (callback) => {
      if (socket.data.user?.role !== 'admin') {
        if (typeof callback === 'function') {
          callback({ ok: false, status: 403, message: 'Access denied: Admin role required' });
        }
        return;
      }
      try {
        const snapshot = await getAllEmployeesLiveStatus();
        socket.emit('monitoring:snapshot', snapshot);
        if (typeof callback === 'function') {
          callback({ ok: true, ...snapshot });
        }
      } catch {
        if (typeof callback === 'function') {
          callback({ ok: false, message: 'Unable to fetch monitoring snapshot' });
        }
      }
    });
  });

  // Per-user notifications namespace (Admin and Employee access their own private room only).
  const notificationsNs = io.of('/notifications');
  notificationsNs.use(async (socket, next) => {
    try {
      const user = await authenticateSocketUser(socket);
      socket.data.user = user;
      return next();
    } catch (err) {
      return next(new Error(err.message || 'Socket authentication failed'));
    }
  });

  notificationsNs.on('connection', async (socket) => {
    const userId = socket.data.user?.id;
    if (!userId) {
      socket.disconnect(true);
      return;
    }

    socket.join(getUserNotificationRoom(userId));

    try {
      const unreadCount = await Notification.countDocuments({
        recipient: userId,
        isRead: false,
      });
      socket.emit('notification:unread_count', { unreadCount });
    } catch (err) {
      console.error('Failed to emit initial unread notification count:', err.message);
    }

    // Never allow subscribing to another user's notification room.
    socket.on('notification:subscribe', (requestedUserId, callback) => {
      if (requestedUserId && String(requestedUserId) !== String(userId)) {
        if (typeof callback === 'function') {
          callback({ ok: false, status: 403, message: 'Access denied: cannot subscribe to another user' });
        }
        return;
      }
      if (typeof callback === 'function') {
        callback({ ok: true, userId });
      }
    });
  });

  notificationsNamespace = notificationsNs;
  ioInstance = io;
  return ioInstance;
}

function emitUserNotificationEvent(recipientId, eventName, payload) {
  if (!notificationsNamespace || !recipientId) {
    return;
  }

  try {
    notificationsNamespace
      .to(getUserNotificationRoom(recipientId))
      .emit(eventName, payload);
  } catch (err) {
    console.error('Notification socket emit error:', err.message);
  }
}

async function emitEmployeeMonitoringUpdate(eventType, employeeId, extra = {}) {
  if (!ioInstance || !employeeId) {
    return;
  }

  try {
    const employeeStatus = await getEmployeeLiveStatus(employeeId);
    ioInstance.to(ADMIN_MONITORING_ROOM).emit('monitoring:status_updated', {
      eventType,
      employeeId: String(employeeId),
      employeeStatus,
      ...extra,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Realtime monitoring emit error:', err.message);
  }
}

module.exports = {
  ADMIN_MONITORING_ROOM,
  EMPLOYEE_LIVE_STATUS,
  getUserNotificationRoom,
  initRealtimeServer,
  getAllEmployeesLiveStatus,
  getEmployeeLiveStatus,
  emitEmployeeMonitoringUpdate,
  emitUserNotificationEvent,
};
