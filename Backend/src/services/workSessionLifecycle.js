const BreakSession = require('../models/BreakSession');
const InactivityPeriod = require('../models/InactivityPeriod');
const TaskTimeSession = require('../models/TaskTimeSession');
const WorkSession = require('../models/WorkSession');
const { stopEmployeeOpenTaskTimer } = require('./taskTimerSync');
const { emitEmployeeMonitoringUpdate } = require('./realtimeMonitoring');

const OPEN_SESSION_STATUSES = ['active', 'paused'];

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getEndOfLocalDay(dateStr) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  if (!year || !month || !day) {
    return new Date();
  }
  return new Date(year, month - 1, day, 23, 59, 59, 999);
}

function calculateDurationSeconds(startTime, endTime) {
  const startMs = new Date(startTime).getTime();
  const endMs = new Date(endTime).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 1000);
}

function formatEmployeeRef(employee) {
  if (!employee || typeof employee !== 'object' || !employee.email) {
    return employee ? String(employee) : null;
  }

  return {
    id: employee._id,
    name: employee.name,
    email: employee.email,
    department: employee.department,
    role: employee.role,
    isActive: employee.isActive,
  };
}

function formatWorkSessionRef(workSession) {
  if (!workSession || typeof workSession !== 'object' || !workSession.date) {
    return workSession ? String(workSession) : null;
  }
  return {
    id: workSession._id,
    date: workSession.date,
    startTime: workSession.startTime,
    endTime: workSession.endTime,
    status: workSession.status,
  };
}

function sumPeriodSeconds(records, now) {
  return records.reduce((sum, rec) => {
    if (rec.status === 'active') {
      return sum + calculateDurationSeconds(rec.startTime, now);
    }
    return sum + (rec.durationSeconds || 0);
  }, 0);
}

function computeSessionMetrics(session, inactivityRecords = [], breakRecords = [], now = new Date()) {
  if (session.status === 'completed') {
    const inactivitySeconds = session.inactivitySeconds || 0;
    const breakSeconds = session.breakSeconds || 0;
    const grossDurationSeconds =
      session.grossDurationSeconds > 0
        ? session.grossDurationSeconds
        : session.endTime
          ? calculateDurationSeconds(session.startTime, session.endTime)
          : session.durationSeconds;
    const activeWorkSeconds = session.durationSeconds || 0;

    return {
      grossDurationSeconds,
      inactivitySeconds,
      breakSeconds,
      durationSeconds: activeWorkSeconds,
      activeWorkSeconds,
    };
  }

  const grossDurationSeconds = calculateDurationSeconds(session.startTime, now);
  const inactivitySeconds = sumPeriodSeconds(inactivityRecords, now);
  const breakSeconds = sumPeriodSeconds(breakRecords, now);
  const activeWorkSeconds = Math.max(0, grossDurationSeconds - inactivitySeconds - breakSeconds);

  return {
    grossDurationSeconds,
    inactivitySeconds,
    breakSeconds,
    durationSeconds: session.durationSeconds || 0,
    activeWorkSeconds,
  };
}

function formatSession(session, metrics = null, now = new Date()) {
  const resolved = metrics || computeSessionMetrics(session, [], [], now);

  return {
    id: session._id,
    employee: formatEmployeeRef(session.employee),
    date: session.date,
    startTime: session.startTime,
    endTime: session.endTime,
    status: session.status,
    lastActivityAt: session.lastActivityAt || null,
    grossDurationSeconds: resolved.grossDurationSeconds,
    inactivitySeconds: resolved.inactivitySeconds,
    breakSeconds: resolved.breakSeconds,
    durationSeconds: resolved.durationSeconds,
    activeWorkSeconds: resolved.activeWorkSeconds,
    elapsedSeconds: resolved.activeWorkSeconds,
    isRecovered: Boolean(session.isRecovered),
    recoveryNote: session.recoveryNote || '',
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  };
}

function formatInactivityPeriod(record, now = new Date()) {
  const isActive = record.status === 'active';
  const elapsedSeconds = isActive
    ? calculateDurationSeconds(record.startTime, now)
    : record.durationSeconds;

  return {
    id: record._id,
    employee: formatEmployeeRef(record.employee),
    workSession: formatWorkSessionRef(record.workSession),
    date: record.date,
    startTime: record.startTime,
    endTime: record.endTime,
    durationSeconds: record.durationSeconds,
    elapsedSeconds,
    status: record.status,
    reason: record.reason,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

async function groupRecordsBySession(sessionIds) {
  if (!sessionIds.length) {
    return { inactivityBySession: new Map(), breaksBySession: new Map() };
  }

  const [inactivityList, breakList] = await Promise.all([
    InactivityPeriod.find({ workSession: { $in: sessionIds } }),
    BreakSession.find({ workSession: { $in: sessionIds } }),
  ]);

  const inactivityBySession = new Map();
  for (const item of inactivityList) {
    const key = String(item.workSession);
    if (!inactivityBySession.has(key)) inactivityBySession.set(key, []);
    inactivityBySession.get(key).push(item);
  }

  const breaksBySession = new Map();
  for (const item of breakList) {
    const key = String(item.workSession);
    if (!breaksBySession.has(key)) breaksBySession.set(key, []);
    breaksBySession.get(key).push(item);
  }

  return { inactivityBySession, breaksBySession };
}

/**
 * Determine a conservative bounded end time for an unclosed previous-day WorkSession
 * so overnight hours without recorded activity are never credited as working time.
 */
function computeStaleSessionEndTime(session, inactivities, breaks, taskTimers, now) {
  const startMs = new Date(session.startTime).getTime();
  const dayCapMs = Math.min(getEndOfLocalDay(session.date).getTime(), now.getTime());

  const candidateMs = [startMs];
  if (session.lastActivityAt) {
    candidateMs.push(new Date(session.lastActivityAt).getTime());
  }
  for (const item of inactivities) {
    if (item.startTime) candidateMs.push(new Date(item.startTime).getTime());
    if (item.endTime) candidateMs.push(new Date(item.endTime).getTime());
  }
  for (const item of breaks) {
    if (item.startTime) candidateMs.push(new Date(item.startTime).getTime());
    if (item.endTime) candidateMs.push(new Date(item.endTime).getTime());
  }
  for (const item of taskTimers) {
    if (item.startedAt) candidateMs.push(new Date(item.startedAt).getTime());
    if (item.endedAt) candidateMs.push(new Date(item.endedAt).getTime());
    if (item.activeSegmentStart) candidateMs.push(new Date(item.activeSegmentStart).getTime());
  }

  const validMaxMs = Math.max(...candidateMs.filter((ms) => Number.isFinite(ms)));
  const boundedMs = Math.min(Math.max(validMaxMs, startMs), Math.max(dayCapMs, startMs));
  return new Date(boundedMs);
}

/**
 * Finalize a specific open WorkSession (and any open BreakSession, InactivityPeriod,
 * or TaskTimeSession attached to this employee) idempotently.
 */
async function finalizeOpenSessionDocument(
  session,
  endTime = new Date(),
  { isRecovered = false, recoveryNote = '' } = {}
) {
  if (!session || session.status === 'completed') {
    return { session: null, breakClosed: false, taskTimerStopped: false };
  }

  const employeeId = session.employee;

  const [activeInactivity, activeBreak] = await Promise.all([
    InactivityPeriod.findOne({
      employee: employeeId,
      workSession: session._id,
      status: 'active',
    }),
    BreakSession.findOne({
      employee: employeeId,
      workSession: session._id,
      status: 'active',
    }),
  ]);

  let breakClosed = false;
  if (activeInactivity) {
    activeInactivity.endTime = endTime;
    activeInactivity.status = 'resolved';
    activeInactivity.durationSeconds = calculateDurationSeconds(
      activeInactivity.startTime,
      endTime
    );
    await activeInactivity.save();
  }

  if (activeBreak) {
    activeBreak.endTime = endTime;
    activeBreak.status = 'completed';
    activeBreak.durationSeconds = calculateDurationSeconds(activeBreak.startTime, endTime);
    await activeBreak.save();
    breakClosed = true;
  }

  const [allInactivity, allBreaks] = await Promise.all([
    InactivityPeriod.find({ workSession: session._id }),
    BreakSession.find({ workSession: session._id }),
  ]);

  const totalInactivitySeconds = allInactivity.reduce(
    (sum, rec) => sum + (rec.durationSeconds || 0),
    0
  );
  const totalBreakSeconds = allBreaks.reduce((sum, rec) => sum + (rec.durationSeconds || 0), 0);
  const grossDurationSeconds = calculateDurationSeconds(session.startTime, endTime);
  const netDurationSeconds = Math.max(
    0,
    grossDurationSeconds - totalInactivitySeconds - totalBreakSeconds
  );

  session.endTime = endTime;
  session.status = 'completed';
  session.grossDurationSeconds = grossDurationSeconds;
  session.inactivitySeconds = totalInactivitySeconds;
  session.breakSeconds = totalBreakSeconds;
  session.durationSeconds = netDurationSeconds;
  if (isRecovered) {
    session.isRecovered = true;
    session.recoveryNote =
      recoveryNote || 'Auto-recovered incomplete session from a previous day';
  }

  await session.save();
  const stoppedTimer = await stopEmployeeOpenTaskTimer(employeeId, endTime);

  return {
    session,
    metrics: {
      grossDurationSeconds,
      inactivitySeconds: totalInactivitySeconds,
      breakSeconds: totalBreakSeconds,
      durationSeconds: netDurationSeconds,
      activeWorkSeconds: netDurationSeconds,
    },
    breakClosed,
    taskTimerStopped: Boolean(stoppedTimer),
  };
}

/**
 * Recover any incomplete WorkSessions from previous dates (or stale duplicate open sessions)
 * for an employee without crediting overnight idle duration. Safe and idempotent to call repeatedly.
 */
async function recoverStaleWorkSessions(employeeId, now = new Date()) {
  const today = getLocalDateString(now);

  const staleSessions = await WorkSession.find({
    employee: employeeId,
    status: { $in: OPEN_SESSION_STATUSES },
    date: { $lt: today },
  }).sort({ startTime: 1 });

  if (!staleSessions.length) {
    return [];
  }

  const recovered = [];
  for (const stale of staleSessions) {
    const [inactivities, breaks, taskTimers] = await Promise.all([
      InactivityPeriod.find({ workSession: stale._id }),
      BreakSession.find({ workSession: stale._id }),
      TaskTimeSession.find({ workSession: stale._id }),
    ]);

    const boundedEnd = computeStaleSessionEndTime(stale, inactivities, breaks, taskTimers, now);
    const finalized = await finalizeOpenSessionDocument(stale, boundedEnd, {
      isRecovered: true,
      recoveryNote: `Recovered incomplete session from ${stale.date} at bounded last activity`,
    });

    if (finalized.session) {
      const formatted = formatSession(finalized.session, finalized.metrics, boundedEnd);
      recovered.push(formatted);
      await emitEmployeeMonitoringUpdate('work_session_ended', employeeId, {
        workSession: formatted,
        recoveredStaleSession: true,
        taskTimerAutoStopped: finalized.taskTimerStopped,
      });
    }
  }

  return recovered;
}

/**
 * Close the employee's currently open WorkSession (plus open break/inactivity/task timer).
 * Returns null safely if no open WorkSession exists.
 */
async function closeEmployeeOpenWorkSession(employeeId, endTime = new Date()) {
  const openSession = await WorkSession.findOne({
    employee: employeeId,
    status: { $in: OPEN_SESSION_STATUSES },
  });

  if (!openSession) {
    return null;
  }

  const finalized = await finalizeOpenSessionDocument(openSession, endTime);
  if (!finalized.session) {
    return null;
  }

  const formatted = formatSession(finalized.session, finalized.metrics, endTime);
  await emitEmployeeMonitoringUpdate('work_session_ended', employeeId, {
    workSession: formatted,
    breakAutoClosed: finalized.breakClosed,
    taskTimerAutoStopped: finalized.taskTimerStopped,
  });

  return {
    session: formatted,
    breakClosed: finalized.breakClosed,
    taskTimerStopped: finalized.taskTimerStopped,
  };
}

/**
 * Ensure an active WorkSession exists for today (recovering any previous-day stale sessions first).
 * Used on automatic Employee login start and explicit POST /api/work-sessions/start.
 */
async function ensureEmployeeWorkSessionStarted(employeeId, now = new Date()) {
  const recoveredSessions = await recoverStaleWorkSessions(employeeId, now);

  const existingOpen = await WorkSession.findOne({
    employee: employeeId,
    status: { $in: OPEN_SESSION_STATUSES },
  });

  if (existingOpen) {
    return {
      created: false,
      session: existingOpen,
      formattedSession: formatSession(existingOpen, null, now),
      recoveredSessions,
    };
  }

  try {
    const session = await WorkSession.create({
      employee: employeeId,
      date: getLocalDateString(now),
      startTime: now,
      endTime: null,
      status: 'active',
      lastActivityAt: now,
      grossDurationSeconds: 0,
      inactivitySeconds: 0,
      breakSeconds: 0,
      durationSeconds: 0,
    });

    const formatted = formatSession(session, null, now);
    await emitEmployeeMonitoringUpdate('work_session_started', employeeId, {
      workSession: formatted,
    });

    return {
      created: true,
      session,
      formattedSession: formatted,
      recoveredSessions,
    };
  } catch (err) {
    if (err.code === 11000) {
      const concurrentSession = await WorkSession.findOne({
        employee: employeeId,
        status: { $in: OPEN_SESSION_STATUSES },
      });
      if (concurrentSession) {
        return {
          created: false,
          session: concurrentSession,
          formattedSession: formatSession(concurrentSession, null, now),
          recoveredSessions,
        };
      }
    }
    throw err;
  }
}

module.exports = {
  OPEN_SESSION_STATUSES,
  getLocalDateString,
  calculateDurationSeconds,
  formatEmployeeRef,
  formatWorkSessionRef,
  sumPeriodSeconds,
  computeSessionMetrics,
  formatSession,
  formatInactivityPeriod,
  groupRecordsBySession,
  recoverStaleWorkSessions,
  closeEmployeeOpenWorkSession,
  ensureEmployeeWorkSessionStarted,
};
