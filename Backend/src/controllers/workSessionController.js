const mongoose = require('mongoose');
const WorkSession = require('../models/WorkSession');
const BreakSession = require('../models/BreakSession');
const Holiday = require('../models/Holiday');
const InactivityPeriod = require('../models/InactivityPeriod');
const LeaveRequest = require('../models/LeaveRequest');
const { pauseEmployeeActiveTaskTimer } = require('../services/taskTimerSync');
const { emitEmployeeMonitoringUpdate } = require('../services/realtimeMonitoring');
const {
  OPEN_SESSION_STATUSES,
  getLocalDateString,
  calculateDurationSeconds,
  computeSessionMetrics,
  formatSession,
  formatInactivityPeriod,
  groupRecordsBySession,
  recoverStaleWorkSessions,
  closeEmployeeOpenWorkSession,
  ensureEmployeeWorkSessionStarted,
} = require('../services/workSessionLifecycle');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_SESSION_STATUSES = ['active', 'paused', 'completed'];
const VALID_INACTIVITY_STATUSES = ['active', 'resolved'];

const DEFAULT_INACTIVITY_THRESHOLD_SECONDS = Number(process.env.INACTIVITY_THRESHOLD_SECONDS) || 300;

/**
 * POST /api/work-sessions/start
 * Start a new work session for the authenticated employee (recovering stale prior-day sessions first).
 */
async function startWorkSession(req, res, next) {
  try {
    const employeeId = req.user._id;
    const result = await ensureEmployeeWorkSessionStarted(employeeId, new Date());

    if (!result.created) {
      return res.status(409).json({
        message: 'An active work session is already running',
        session: result.formattedSession,
      });
    }

    return res.status(201).json({
      message: 'Work session started successfully',
      session: result.formattedSession,
      recoveredSessions: result.recoveredSessions,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: 'An active work session is already running',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * POST /api/work-sessions/end
 * End the authenticated employee's open work session, resolving any active inactivity/break/task timer
 * and storing net productive work duration safely.
 */
async function endWorkSession(req, res, next) {
  try {
    const employeeId = req.user._id;
    const closed = await closeEmployeeOpenWorkSession(employeeId, new Date());

    if (!closed) {
      return res.status(404).json({
        message: 'No active work session found',
      });
    }

    return res.status(200).json({
      message: 'Work session ended successfully',
      session: closed.session,
      breakAutoClosed: closed.breakClosed,
      taskTimerAutoStopped: closed.taskTimerStopped,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/work-sessions/activity
 * Lightweight heartbeat from the browser to sync lastActivityAt without closing or restarting sessions.
 */
async function recordActivityHeartbeat(req, res, next) {
  try {
    const employeeId = req.user._id;
    const now = new Date();
    await recoverStaleWorkSessions(employeeId, now);

    const session = await WorkSession.findOne({
      employee: employeeId,
      status: { $in: OPEN_SESSION_STATUSES },
    });

    if (!session) {
      return res.status(404).json({ message: 'No open work session found' });
    }

    session.lastActivityAt = now;
    await session.save();

    return res.status(200).json({
      message: 'Activity recorded',
      sessionId: session._id,
      status: session.status,
      lastActivityAt: session.lastActivityAt,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/work-sessions/inactivity/pause
 * Pause the employee's active work session due to inactivity and start an InactivityPeriod.
 * Skipped if an active break is running; idempotent if already paused.
 */
async function pauseForInactivity(req, res, next) {
  try {
    const employeeId = req.user._id;
    const nowCheck = new Date();
    await recoverStaleWorkSessions(employeeId, nowCheck);

    const session = await WorkSession.findOne({
      employee: employeeId,
      status: { $in: OPEN_SESSION_STATUSES },
    });

    if (!session) {
      return res.status(404).json({ message: 'No active work session found' });
    }

    const activeBreak = await BreakSession.findOne({
      employee: employeeId,
      status: 'active',
    });

    if (activeBreak) {
      return res.status(409).json({
        message: 'Cannot record inactivity while an active break is running',
      });
    }

    const existingInactivity = await InactivityPeriod.findOne({
      employee: employeeId,
      workSession: session._id,
      status: 'active',
    });

    if (session.status === 'paused' && existingInactivity) {
      return res.status(200).json({
        message: 'Work session is already paused due to inactivity',
        alreadyPaused: true,
        session: formatSession(session),
        inactivityPeriod: formatInactivityPeriod(existingInactivity),
      });
    }

    const now = new Date();
    let inactivityPeriod = existingInactivity;

    if (!inactivityPeriod) {
      inactivityPeriod = await InactivityPeriod.create({
        employee: employeeId,
        workSession: session._id,
        date: session.date || getLocalDateString(now),
        startTime: now,
        endTime: null,
        durationSeconds: 0,
        status: 'active',
        reason: 'inactivity',
      });
    }

    if (session.status !== 'paused') {
      session.status = 'paused';
      await session.save();
    }

    const pausedTimer = await pauseEmployeeActiveTaskTimer(employeeId, 'inactivity', now);

    const { inactivityBySession, breaksBySession } = await groupRecordsBySession([session._id]);
    const metrics = computeSessionMetrics(
      session,
      inactivityBySession.get(String(session._id)) || [],
      breaksBySession.get(String(session._id)) || [],
      now
    );

    const formattedSession = formatSession(session, metrics, now);
    const formattedInactivity = formatInactivityPeriod(inactivityPeriod, now);

    await emitEmployeeMonitoringUpdate('inactivity_paused', employeeId, {
      workSession: formattedSession,
      inactivityPeriod: formattedInactivity,
      taskTimerAutoPaused: Boolean(pausedTimer),
    });

    return res.status(200).json({
      message: 'Work session paused due to inactivity',
      alreadyPaused: false,
      session: formattedSession,
      inactivityPeriod: formattedInactivity,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(200).json({
        message: 'Work session is already paused due to inactivity',
        alreadyPaused: true,
      });
    }
    return next(err);
  }
}

/**
 * POST /api/work-sessions/inactivity/resume
 * Close any active InactivityPeriod and resume the employee's work session.
 * Idempotent if the session is already active.
 */
async function resumeFromInactivity(req, res, next) {
  try {
    const employeeId = req.user._id;

    const session = await WorkSession.findOne({
      employee: employeeId,
      status: { $in: OPEN_SESSION_STATUSES },
    });

    if (!session) {
      return res.status(404).json({ message: 'No open work session found' });
    }

    const now = new Date();
    const activeInactivity = await InactivityPeriod.findOne({
      employee: employeeId,
      workSession: session._id,
      status: 'active',
    });

    if (!activeInactivity && session.status === 'active') {
      session.lastActivityAt = now;
      await session.save();

      const { inactivityBySession, breaksBySession } = await groupRecordsBySession([session._id]);
      const metrics = computeSessionMetrics(
        session,
        inactivityBySession.get(String(session._id)) || [],
        breaksBySession.get(String(session._id)) || [],
        now
      );

      return res.status(200).json({
        message: 'Work session is already active',
        alreadyActive: true,
        session: formatSession(session, metrics, now),
        inactivityPeriod: null,
      });
    }

    if (activeInactivity) {
      activeInactivity.endTime = now;
      activeInactivity.status = 'resolved';
      activeInactivity.durationSeconds = calculateDurationSeconds(
        activeInactivity.startTime,
        now
      );
      await activeInactivity.save();
    }

    const allInactivity = await InactivityPeriod.find({ workSession: session._id });
    const totalInactivitySeconds = allInactivity.reduce(
      (sum, rec) => sum + (rec.durationSeconds || 0),
      0
    );

    session.status = 'active';
    session.lastActivityAt = now;
    session.inactivitySeconds = totalInactivitySeconds;
    await session.save();

    const { breaksBySession } = await groupRecordsBySession([session._id]);
    const metrics = computeSessionMetrics(
      session,
      allInactivity,
      breaksBySession.get(String(session._id)) || [],
      now
    );

    const formattedSession = formatSession(session, metrics, now);
    const formattedInactivity = activeInactivity ? formatInactivityPeriod(activeInactivity, now) : null;

    await emitEmployeeMonitoringUpdate('inactivity_resumed', employeeId, {
      workSession: formattedSession,
      inactivityPeriod: formattedInactivity,
    });

    return res.status(200).json({
      message: 'Work session resumed',
      alreadyActive: false,
      session: formattedSession,
      inactivityPeriod: formattedInactivity,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/work-sessions/me
 * Return the authenticated employee's current open session, active break/inactivity state,
 * and today's productive work summary.
 */
async function getMyWorkSessions(req, res, next) {
  try {
    const employeeId = req.user._id;
    const now = new Date();
    const today = getLocalDateString(now);
    const recoveredSessions = await recoverStaleWorkSessions(employeeId, now);

    const [openSession, todaySessions, activeBreak, activeInactivity] = await Promise.all([
      WorkSession.findOne({ employee: employeeId, status: { $in: OPEN_SESSION_STATUSES } }),
      WorkSession.find({ employee: employeeId, date: today }).sort({ startTime: -1 }),
      BreakSession.findOne({ employee: employeeId, status: 'active' }).select(
        'breakTypeName startTime status'
      ),
      InactivityPeriod.findOne({ employee: employeeId, status: 'active' }),
    ]);

    const sessionIds = todaySessions.map((s) => s._id);
    if (openSession && !sessionIds.some((id) => String(id) === String(openSession._id))) {
      sessionIds.push(openSession._id);
    }

    const { inactivityBySession, breaksBySession } = await groupRecordsBySession(sessionIds);

    const formatWithMetrics = (session) => {
      const key = String(session._id);
      const metrics = computeSessionMetrics(
        session,
        inactivityBySession.get(key) || [],
        breaksBySession.get(key) || [],
        now
      );
      return formatSession(session, metrics, now);
    };

    const formattedTodaySessions = todaySessions.map(formatWithMetrics);
    const totalDurationSeconds = formattedTodaySessions.reduce(
      (sum, session) => sum + session.activeWorkSeconds,
      0
    );
    const totalInactivitySeconds = formattedTodaySessions.reduce(
      (sum, session) => sum + session.inactivitySeconds,
      0
    );
    const totalBreakSeconds = formattedTodaySessions.reduce(
      (sum, session) => sum + session.breakSeconds,
      0
    );
    const completedSessions = formattedTodaySessions.filter(
      (session) => session.status === 'completed'
    ).length;

    return res.status(200).json({
      date: today,
      inactivityThresholdSeconds: DEFAULT_INACTIVITY_THRESHOLD_SECONDS,
      activeSession: openSession ? formatWithMetrics(openSession) : null,
      onBreak: Boolean(activeBreak),
      activeBreak: activeBreak
        ? {
            id: activeBreak._id,
            breakTypeName: activeBreak.breakTypeName,
            startTime: activeBreak.startTime,
            status: activeBreak.status,
          }
        : null,
      activeInactivity: activeInactivity ? formatInactivityPeriod(activeInactivity, now) : null,
      recoveredSessions,
      todaySummary: {
        totalSessions: formattedTodaySessions.length,
        completedSessions,
        hasActiveSession: Boolean(openSession),
        totalDurationSeconds,
        totalInactivitySeconds,
        totalBreakSeconds,
      },
      todaySessions: formattedTodaySessions,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/work-sessions
 * Admin-only endpoint to view employee attendance and work session records.
 */
async function getAllWorkSessions(req, res, next) {
  try {
    const { employeeId, date, status } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.employee = employeeId;
    }

    if (date !== undefined && String(date).trim() !== '') {
      const trimmedDate = String(date).trim();
      if (!DATE_STRING_REGEX.test(trimmedDate)) {
        return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
      }
      filter.date = trimmedDate;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!VALID_SESSION_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'status must be active, paused, or completed' });
      }
      filter.status = status;
    }

    const now = new Date();
    const sessions = await WorkSession.find(filter)
      .populate('employee', 'name email department role isActive')
      .sort({ startTime: -1 });

    const { inactivityBySession, breaksBySession } = await groupRecordsBySession(
      sessions.map((s) => s._id)
    );

    const formattedSessions = sessions.map((session) => {
      const key = String(session._id);
      const metrics = computeSessionMetrics(
        session,
        inactivityBySession.get(key) || [],
        breaksBySession.get(key) || [],
        now
      );
      return formatSession(session, metrics, now);
    });

    const activeCount = formattedSessions.filter((s) => s.status === 'active').length;
    const pausedCount = formattedSessions.filter((s) => s.status === 'paused').length;
    const completedCount = formattedSessions.filter((s) => s.status === 'completed').length;
    const totalDurationSeconds = formattedSessions.reduce(
      (sum, s) => sum + s.durationSeconds,
      0
    );

    return res.status(200).json({
      sessions: formattedSessions,
      summary: {
        totalRecords: formattedSessions.length,
        activeCount,
        pausedCount,
        completedCount,
        totalDurationSeconds,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/work-sessions/inactivity
 * Admin-only endpoint to view employee inactivity periods.
 */
async function getAllInactivityPeriods(req, res, next) {
  try {
    const { employeeId, workSessionId, date, status } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.employee = employeeId;
    }

    if (workSessionId !== undefined && String(workSessionId).trim() !== '') {
      if (!mongoose.isValidObjectId(workSessionId)) {
        return res.status(400).json({ message: 'Invalid workSessionId parameter' });
      }
      filter.workSession = workSessionId;
    }

    if (date !== undefined && String(date).trim() !== '') {
      const trimmedDate = String(date).trim();
      if (!DATE_STRING_REGEX.test(trimmedDate)) {
        return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
      }
      filter.date = trimmedDate;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!VALID_INACTIVITY_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'status must be active or resolved' });
      }
      filter.status = status;
    }

    const now = new Date();
    const records = await InactivityPeriod.find(filter)
      .populate('employee', 'name email department role isActive')
      .populate('workSession', 'date startTime endTime status')
      .sort({ startTime: -1 });

    const formatted = records.map((rec) => formatInactivityPeriod(rec, now));
    const activeCount = formatted.filter((r) => r.status === 'active').length;
    const resolvedCount = formatted.filter((r) => r.status === 'resolved').length;
    const totalInactivitySeconds = formatted.reduce((sum, r) => sum + r.elapsedSeconds, 0);

    return res.status(200).json({
      inactivityRecords: formatted,
      summary: {
        totalRecords: formatted.length,
        activeCount,
        resolvedCount,
        totalInactivitySeconds,
      },
    });
  } catch (err) {
    return next(err);
  }
}

function isValidCalendarDateStr(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_STRING_REGEX.test(dateStr.trim())) {
    return false;
  }
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.getUTCFullYear() === y && utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
}

function listCalendarDatesDesc(startStr, endStr) {
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  const dayMs = 24 * 60 * 60 * 1000;
  const dates = [];
  for (let ms = endMs; ms >= startMs; ms -= dayMs) {
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
  }
  return dates;
}

/**
 * GET /api/work-sessions/attendance/me
 * Employee-only: personal attendance status (today) and attendance history across Present,
 * Absent, Full-Day Leave, Half-Day Leave, and Holiday.
 */
async function getMyAttendanceHistory(req, res, next) {
  try {
    const employeeId = req.user._id;
    const now = new Date();
    const today = getLocalDateString(now);

    const defaultStartDate = new Date(now);
    defaultStartDate.setDate(defaultStartDate.getDate() - 13);
    const defaultStartStr = getLocalDateString(defaultStartDate);

    const { startDate, endDate, status = 'all' } = req.query || {};
    const resolvedStart =
      startDate !== undefined && String(startDate).trim() !== ''
        ? String(startDate).trim()
        : defaultStartStr;
    const resolvedEnd =
      endDate !== undefined && String(endDate).trim() !== ''
        ? String(endDate).trim()
        : today;

    if (!isValidCalendarDateStr(resolvedStart) || !isValidCalendarDateStr(resolvedEnd)) {
      return res.status(400).json({ message: 'startDate and endDate must be valid YYYY-MM-DD dates' });
    }
    if (resolvedStart > resolvedEnd) {
      return res.status(400).json({ message: 'startDate cannot be after endDate' });
    }

    const calendarDays = listCalendarDatesDesc(resolvedStart, resolvedEnd);
    if (calendarDays.length > 93) {
      return res.status(400).json({ message: 'Date range cannot exceed 93 days' });
    }

    const validStatuses = ['all', 'present', 'absent', 'on_leave', 'full-day', 'half-day', 'holiday'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({
        message: 'status must be all, present, absent, on_leave, full-day, half-day, or holiday',
      });
    }

    const [sessions, approvedLeaves, holidays, todaySessions, todayLeave, todayHoliday] =
      await Promise.all([
        WorkSession.find({
          employee: employeeId,
          date: { $gte: resolvedStart, $lte: resolvedEnd },
        }).sort({ startTime: -1 }),
        LeaveRequest.find({
          employee: employeeId,
          status: 'approved',
          leaveDate: { $gte: resolvedStart, $lte: resolvedEnd },
        }),
        Holiday.find({
          isActive: true,
          date: { $gte: resolvedStart, $lte: resolvedEnd },
        }),
        WorkSession.find({ employee: employeeId, date: today }).sort({ startTime: -1 }),
        LeaveRequest.findOne({ employee: employeeId, status: 'approved', leaveDate: today }),
        Holiday.findOne({ isActive: true, date: today }),
      ]);

    const allSessionIds = [...sessions, ...todaySessions].map((s) => s._id);
    const { inactivityBySession, breaksBySession } = await groupRecordsBySession(allSessionIds);

    const sessionsByDate = new Map();
    for (const s of sessions) {
      if (!sessionsByDate.has(s.date)) sessionsByDate.set(s.date, []);
      sessionsByDate.get(s.date).push(s);
    }

    const leaveByDate = new Map();
    for (const l of approvedLeaves) {
      leaveByDate.set(l.leaveDate, l);
    }

    const holidayByDate = new Map();
    for (const h of holidays) {
      holidayByDate.set(h.date, h);
    }

    const empCreatedStr = getLocalDateString(req.user.createdAt || now);
    const records = [];

    for (const dayStr of calendarDays) {
      const daySessions = sessionsByDate.get(dayStr) || [];
      const dayLeave = leaveByDate.get(dayStr) || null;
      const dayHoliday = holidayByDate.get(dayStr) || null;

      if (daySessions.length > 0) {
        for (const s of daySessions) {
          const key = String(s._id);
          const m = computeSessionMetrics(
            s,
            inactivityBySession.get(key) || [],
            breaksBySession.get(key) || [],
            now
          );
          const leaveType = dayLeave ? dayLeave.leaveType : null;
          const attendanceLabel =
            leaveType === 'half-day'
              ? 'Present + Half-Day Leave'
              : leaveType === 'full-day'
                ? 'Present (Full-Day Leave Approved)'
                : dayHoliday
                  ? `Present (Holiday: ${dayHoliday.name})`
                  : 'Present';

          records.push({
            recordId: key,
            date: dayStr,
            attendanceStatus: 'present',
            attendanceLabel,
            leaveType,
            holidayName: dayHoliday ? dayHoliday.name : null,
            sessionStatus: s.status,
            loginTime: s.startTime,
            logoutTime: s.endTime,
            breakDurationSeconds: m.breakSeconds,
            inactivityDurationSeconds: m.inactivitySeconds,
            workDurationSeconds: m.activeWorkSeconds,
          });
        }
      } else if (dayHoliday) {
        records.push({
          recordId: `holiday_${dayHoliday._id}_${dayStr}`,
          date: dayStr,
          attendanceStatus: 'holiday',
          attendanceLabel: 'Holiday',
          leaveType: null,
          holidayName: dayHoliday.name,
          sessionStatus: dayHoliday.name,
          loginTime: null,
          logoutTime: null,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
          workDurationSeconds: 0,
        });
      } else if (dayLeave) {
        records.push({
          recordId: `leave_${dayLeave._id}`,
          date: dayStr,
          attendanceStatus: 'on_leave',
          attendanceLabel: dayLeave.leaveType === 'half-day' ? 'Half-Day Leave' : 'Full-Day Leave',
          leaveType: dayLeave.leaveType,
          holidayName: null,
          sessionStatus: dayLeave.leaveType,
          loginTime: null,
          logoutTime: null,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
          workDurationSeconds: 0,
        });
      } else if (dayStr <= today && dayStr >= empCreatedStr) {
        records.push({
          recordId: `absent_${dayStr}`,
          date: dayStr,
          attendanceStatus: 'absent',
          attendanceLabel: 'Absent',
          leaveType: null,
          holidayName: null,
          sessionStatus: null,
          loginTime: null,
          logoutTime: null,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
          workDurationSeconds: 0,
        });
      }
    }

    // Explicit summary of today's attendance regardless of filter range
    let todayAttendance;
    if (todaySessions.length > 0) {
      const leaveType = todayLeave ? todayLeave.leaveType : null;
      todayAttendance = {
        date: today,
        attendanceStatus: 'present',
        attendanceLabel:
          leaveType === 'half-day'
            ? 'Present + Half-Day Leave'
            : todayHoliday
              ? `Present (Holiday: ${todayHoliday.name})`
              : 'Present',
        leaveType,
        holidayName: todayHoliday ? todayHoliday.name : null,
      };
    } else if (todayHoliday) {
      todayAttendance = {
        date: today,
        attendanceStatus: 'holiday',
        attendanceLabel: `Holiday (${todayHoliday.name})`,
        leaveType: null,
        holidayName: todayHoliday.name,
      };
    } else if (todayLeave) {
      todayAttendance = {
        date: today,
        attendanceStatus: 'on_leave',
        attendanceLabel: todayLeave.leaveType === 'half-day' ? 'Half-Day Leave' : 'Full-Day Leave',
        leaveType: todayLeave.leaveType,
        holidayName: null,
      };
    } else {
      todayAttendance = {
        date: today,
        attendanceStatus: 'not_marked',
        attendanceLabel: 'No session recorded today',
        leaveType: null,
        holidayName: null,
      };
    }

    const filteredRecords =
      status === 'all'
        ? records
        : records.filter((rec) => {
            if (status === 'on_leave') {
              return rec.attendanceStatus === 'on_leave' || Boolean(rec.leaveType);
            }
            if (status === 'full-day' || status === 'half-day') {
              return rec.leaveType === status;
            }
            return rec.attendanceStatus === status;
          });

    return res.status(200).json({
      range: { startDate: resolvedStart, endDate: resolvedEnd },
      todayAttendance,
      records: filteredRecords,
      summary: {
        totalRecords: filteredRecords.length,
        presentCount: filteredRecords.filter((r) => r.attendanceStatus === 'present').length,
        absentCount: filteredRecords.filter((r) => r.attendanceStatus === 'absent').length,
        fullDayLeaveCount: filteredRecords.filter((r) => r.leaveType === 'full-day').length,
        halfDayLeaveCount: filteredRecords.filter((r) => r.leaveType === 'half-day').length,
        holidayCount: filteredRecords.filter((r) => r.attendanceStatus === 'holiday').length,
        totalWorkDurationSeconds: filteredRecords.reduce((s, r) => s + r.workDurationSeconds, 0),
        totalBreakDurationSeconds: filteredRecords.reduce((s, r) => s + r.breakDurationSeconds, 0),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  startWorkSession,
  endWorkSession,
  recordActivityHeartbeat,
  pauseForInactivity,
  resumeFromInactivity,
  getMyWorkSessions,
  getMyAttendanceHistory,
  getAllWorkSessions,
  getAllInactivityPeriods,
};
