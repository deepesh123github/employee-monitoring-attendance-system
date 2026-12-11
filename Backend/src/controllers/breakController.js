const mongoose = require('mongoose');
const BreakSession = require('../models/BreakSession');
const BreakType = require('../models/BreakType');
const WorkSession = require('../models/WorkSession');
const {
  pauseEmployeeActiveTaskTimer,
  resumeBreakPausedTaskTimer,
} = require('../services/taskTimerSync');
const { emitEmployeeMonitoringUpdate } = require('../services/realtimeMonitoring');
const { recoverStaleWorkSessions } = require('../services/workSessionLifecycle');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

function formatBreakTypeRef(breakType) {
  if (!breakType || typeof breakType !== 'object' || !breakType.name) {
    return breakType ? String(breakType) : null;
  }
  return {
    id: breakType._id,
    name: breakType.name,
    category: breakType.category,
    maxDurationMinutes: breakType.maxDurationMinutes,
    isActive: breakType.isActive,
  };
}

function formatBreakSession(breakSession, now = new Date()) {
  const isActive = breakSession.status === 'active';
  const elapsedSeconds = isActive
    ? calculateDurationSeconds(breakSession.startTime, now)
    : breakSession.durationSeconds;

  return {
    id: breakSession._id,
    employee: formatEmployeeRef(breakSession.employee),
    workSession: formatWorkSessionRef(breakSession.workSession),
    breakType: formatBreakTypeRef(breakSession.breakType),
    breakTypeName: breakSession.breakTypeName,
    date: breakSession.date,
    startTime: breakSession.startTime,
    endTime: breakSession.endTime,
    durationSeconds: breakSession.durationSeconds,
    elapsedSeconds,
    status: breakSession.status,
    createdAt: breakSession.createdAt,
    updatedAt: breakSession.updatedAt,
  };
}

/**
 * POST /api/breaks/start
 * Start a break for the authenticated employee inside their active WorkSession.
 */
async function startBreak(req, res, next) {
  try {
    const employeeId = req.user._id;
    const { breakTypeId } = req.body || {};

    if (!breakTypeId || !mongoose.isValidObjectId(breakTypeId)) {
      return res.status(400).json({ message: 'A valid breakTypeId is required' });
    }

    await recoverStaleWorkSessions(employeeId);

    const activeWorkSession = await WorkSession.findOne({
      employee: employeeId,
      status: 'active',
    });

    if (!activeWorkSession) {
      return res.status(400).json({
        message: 'You must have an active work session before starting a break',
      });
    }

    const existingActiveBreak = await BreakSession.findOne({
      employee: employeeId,
      status: 'active',
    });

    if (existingActiveBreak) {
      return res.status(409).json({
        message: 'An active break is already running',
        breakSession: formatBreakSession(existingActiveBreak),
      });
    }

    const breakType = await BreakType.findById(breakTypeId);
    if (!breakType) {
      return res.status(404).json({ message: 'Break type not found' });
    }

    if (!breakType.isActive) {
      return res.status(400).json({
        message: 'Selected break type is inactive and cannot be used',
      });
    }

    const now = new Date();
    const breakSession = await BreakSession.create({
      employee: employeeId,
      workSession: activeWorkSession._id,
      breakType: breakType._id,
      breakTypeName: breakType.name,
      date: activeWorkSession.date || getLocalDateString(now),
      startTime: now,
      endTime: null,
      durationSeconds: 0,
      status: 'active',
    });

    const pausedTimer = await pauseEmployeeActiveTaskTimer(employeeId, 'break', now);
    const formattedBreak = formatBreakSession(breakSession, now);

    await emitEmployeeMonitoringUpdate('break_started', employeeId, {
      breakSession: formattedBreak,
      taskTimerAutoPaused: Boolean(pausedTimer),
    });

    return res.status(201).json({
      message: 'Break started successfully',
      breakSession: formattedBreak,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: 'An active break is already running',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * POST /api/breaks/end
 * End the authenticated employee's own active break and persist duration safely.
 */
async function endBreak(req, res, next) {
  try {
    const employeeId = req.user._id;

    const breakSession = await BreakSession.findOne({
      employee: employeeId,
      status: 'active',
    });

    if (!breakSession) {
      return res.status(404).json({ message: 'No active break found' });
    }

    const endTime = new Date();
    breakSession.endTime = endTime;
    breakSession.status = 'completed';
    breakSession.durationSeconds = calculateDurationSeconds(breakSession.startTime, endTime);

    await breakSession.save();

    const resumedTimer = await resumeBreakPausedTaskTimer(employeeId, endTime);
    const formattedBreak = formatBreakSession(breakSession, endTime);
    await emitEmployeeMonitoringUpdate('break_ended', employeeId, {
      breakSession: formattedBreak,
      taskTimerAutoResumed: Boolean(resumedTimer),
    });

    return res.status(200).json({
      message: 'Break ended successfully',
      breakSession: formattedBreak,
      taskTimerAutoResumed: Boolean(resumedTimer),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/breaks/me
 * Return the authenticated employee's active break and today's break summary.
 */
async function getMyBreaks(req, res, next) {
  try {
    const employeeId = req.user._id;
    const now = new Date();
    const today = getLocalDateString(now);
    const { date } = req.query || {};

    const historyFilter = { employee: employeeId };
    if (date !== undefined && String(date).trim() !== '') {
      const trimmedDate = String(date).trim();
      if (!DATE_STRING_REGEX.test(trimmedDate)) {
        return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
      }
      historyFilter.date = trimmedDate;
    }

    const [activeBreak, todayBreaks, historyBreaks] = await Promise.all([
      BreakSession.findOne({ employee: employeeId, status: 'active' }).populate(
        'breakType',
        'name category maxDurationMinutes isActive'
      ),
      BreakSession.find({ employee: employeeId, date: today })
        .populate('breakType', 'name category maxDurationMinutes isActive')
        .sort({ startTime: -1 }),
      BreakSession.find(historyFilter)
        .populate('breakType', 'name category maxDurationMinutes isActive')
        .sort({ startTime: -1 })
        .limit(100),
    ]);

    const formattedTodayBreaks = todayBreaks.map((item) => formatBreakSession(item, now));
    const formattedHistory = historyBreaks.map((item) => formatBreakSession(item, now));
    const completedBreaks = formattedTodayBreaks.filter((b) => b.status === 'completed').length;
    const totalDurationSeconds = formattedTodayBreaks.reduce(
      (sum, b) => sum + b.elapsedSeconds,
      0
    );

    return res.status(200).json({
      date: today,
      activeBreak: activeBreak ? formatBreakSession(activeBreak, now) : null,
      todaySummary: {
        totalBreaks: formattedTodayBreaks.length,
        completedBreaks,
        hasActiveBreak: Boolean(activeBreak),
        totalDurationSeconds,
      },
      todayBreaks: formattedTodayBreaks,
      breakHistory: formattedHistory,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/breaks
 * Admin-only view of employee break records with optional filters.
 */
async function getAllBreaks(req, res, next) {
  try {
    const { employeeId, workSessionId, breakTypeId, date, status } = req.query || {};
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

    if (breakTypeId !== undefined && String(breakTypeId).trim() !== '') {
      if (!mongoose.isValidObjectId(breakTypeId)) {
        return res.status(400).json({ message: 'Invalid breakTypeId parameter' });
      }
      filter.breakType = breakTypeId;
    }

    if (date !== undefined && String(date).trim() !== '') {
      const trimmedDate = String(date).trim();
      if (!DATE_STRING_REGEX.test(trimmedDate)) {
        return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
      }
      filter.date = trimmedDate;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!['active', 'completed'].includes(status)) {
        return res.status(400).json({ message: 'status must be active or completed' });
      }
      filter.status = status;
    }

    const now = new Date();
    const breaks = await BreakSession.find(filter)
      .populate('employee', 'name email department role isActive')
      .populate('workSession', 'date startTime endTime status')
      .populate('breakType', 'name category maxDurationMinutes isActive')
      .sort({ startTime: -1 });

    const formattedBreaks = breaks.map((item) => formatBreakSession(item, now));
    const activeCount = formattedBreaks.filter((b) => b.status === 'active').length;
    const completedCount = formattedBreaks.filter((b) => b.status === 'completed').length;
    const totalDurationSeconds = formattedBreaks.reduce((sum, b) => sum + b.durationSeconds, 0);

    return res.status(200).json({
      breaks: formattedBreaks,
      summary: {
        totalRecords: formattedBreaks.length,
        activeCount,
        completedCount,
        totalDurationSeconds,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  startBreak,
  endBreak,
  getMyBreaks,
  getAllBreaks,
};
