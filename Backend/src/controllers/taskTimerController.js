const mongoose = require('mongoose');
const BreakSession = require('../models/BreakSession');
const Task = require('../models/Task');
const TaskTimeSession = require('../models/TaskTimeSession');
const WorkSession = require('../models/WorkSession');
const {
  calculateElapsedSeconds,
  pauseEmployeeActiveTaskTimer,
  stopEmployeeOpenTaskTimer,
} = require('../services/taskTimerSync');
const { emitEmployeeMonitoringUpdate } = require('../services/realtimeMonitoring');
const { recoverStaleWorkSessions } = require('../services/workSessionLifecycle');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIMER_STATUSES = ['active', 'paused', 'completed'];

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatUserRef(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc.email) {
    return userDoc ? String(userDoc) : null;
  }
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email,
    department: userDoc.department,
    role: userDoc.role,
    isActive: userDoc.isActive,
  };
}

function formatTaskRef(taskDoc) {
  if (!taskDoc || typeof taskDoc !== 'object' || !taskDoc.title) {
    return taskDoc ? String(taskDoc) : null;
  }
  return {
    id: taskDoc._id,
    title: taskDoc.title,
    priority: taskDoc.priority,
    status: taskDoc.status === 'assigned' ? 'pending' : taskDoc.status,
    deadline: taskDoc.deadline,
  };
}

function computeTotalElapsedSeconds(timer, now = new Date()) {
  const base = timer.accumulatedSeconds || 0;
  if (timer.status === 'active' && timer.activeSegmentStart) {
    return base + calculateElapsedSeconds(timer.activeSegmentStart, now);
  }
  return base;
}

function formatTaskTimer(timer, now = new Date()) {
  return {
    id: timer._id,
    employee: formatUserRef(timer.employee),
    task: formatTaskRef(timer.task),
    workSession: timer.workSession ? String(timer.workSession) : null,
    date: timer.date,
    status: timer.status,
    pauseReason: timer.pauseReason || null,
    startedAt: timer.startedAt,
    endedAt: timer.endedAt,
    accumulatedSeconds: timer.accumulatedSeconds || 0,
    elapsedSeconds: computeTotalElapsedSeconds(timer, now),
    createdAt: timer.createdAt,
    updatedAt: timer.updatedAt,
  };
}

/**
 * POST /api/task-timers/start
 * Start tracking time on an assigned task while an active (non-paused) WorkSession is running
 * and no active break is open.
 */
async function startTaskTimer(req, res, next) {
  try {
    const employeeId = req.user._id;
    const { taskId } = req.body || {};

    if (!taskId || !mongoose.isValidObjectId(taskId)) {
      return res.status(400).json({ message: 'A valid taskId is required' });
    }

    const task = await Task.findById(taskId);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    if (String(task.assignedEmployee) !== String(employeeId)) {
      return res.status(403).json({
        message: 'You cannot track time against a task assigned to another employee',
      });
    }

    await recoverStaleWorkSessions(employeeId);

    const activeWorkSession = await WorkSession.findOne({
      employee: employeeId,
      status: { $in: ['active', 'paused'] },
    });

    if (!activeWorkSession) {
      return res.status(400).json({
        message: 'You must have an active work session before starting a task timer',
      });
    }

    if (activeWorkSession.status === 'paused') {
      return res.status(409).json({
        message: 'Cannot start a task timer while your work session is paused due to inactivity',
      });
    }

    const activeBreak = await BreakSession.findOne({
      employee: employeeId,
      status: 'active',
    });

    if (activeBreak) {
      return res.status(409).json({
        message: 'Cannot start a task timer while an active break is running',
      });
    }

    const existingOpenTimer = await TaskTimeSession.findOne({
      employee: employeeId,
      status: { $in: ['active', 'paused'] },
    }).populate('task', 'title priority status deadline');

    if (existingOpenTimer) {
      return res.status(409).json({
        message: 'An open task timer already exists. Please stop it before starting another.',
        taskTimer: formatTaskTimer(existingOpenTimer),
      });
    }

    const now = new Date();
    const timer = await TaskTimeSession.create({
      employee: employeeId,
      task: task._id,
      workSession: activeWorkSession._id,
      date: activeWorkSession.date || getLocalDateString(now),
      status: 'active',
      pauseReason: null,
      startedAt: now,
      endedAt: null,
      activeSegmentStart: now,
      accumulatedSeconds: 0,
    });

    await timer.populate('task', 'title priority status deadline');
    const formattedTimer = formatTaskTimer(timer, now);

    await emitEmployeeMonitoringUpdate('task_timer_started', employeeId, {
      taskTimer: formattedTimer,
    });

    return res.status(201).json({
      message: 'Task timer started successfully',
      taskTimer: formattedTimer,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: 'An open task timer already exists. Please stop it before starting another.',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * POST /api/task-timers/pause
 * Manually pause the authenticated employee's active task timer.
 */
async function pauseTaskTimer(req, res, next) {
  try {
    const employeeId = req.user._id;
    const openTimer = await TaskTimeSession.findOne({
      employee: employeeId,
      status: { $in: ['active', 'paused'] },
    }).populate('task', 'title priority status deadline');

    if (!openTimer) {
      return res.status(404).json({ message: 'No active task timer found' });
    }

    if (openTimer.status === 'paused') {
      return res.status(200).json({
        message: 'Task timer is already paused',
        alreadyPaused: true,
        taskTimer: formatTaskTimer(openTimer),
      });
    }

    const paused = await pauseEmployeeActiveTaskTimer(employeeId, 'manual', new Date());
    await paused.populate('task', 'title priority status deadline');
    const formattedTimer = formatTaskTimer(paused);

    await emitEmployeeMonitoringUpdate('task_timer_paused', employeeId, {
      taskTimer: formattedTimer,
    });

    return res.status(200).json({
      message: 'Task timer paused',
      alreadyPaused: false,
      taskTimer: formattedTimer,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/task-timers/resume
 * Resume a paused task timer only when the employee's WorkSession is active and no break is active.
 */
async function resumeTaskTimer(req, res, next) {
  try {
    const employeeId = req.user._id;
    const openTimer = await TaskTimeSession.findOne({
      employee: employeeId,
      status: { $in: ['active', 'paused'] },
    }).populate('task', 'title priority status deadline');

    if (!openTimer) {
      return res.status(404).json({ message: 'No open task timer found' });
    }

    const openWorkSession = await WorkSession.findOne({
      employee: employeeId,
      status: { $in: ['active', 'paused'] },
    });

    if (!openWorkSession || openWorkSession.status !== 'active') {
      return res.status(409).json({
        message: 'Cannot resume task timer while work session is paused or inactive',
      });
    }

    const activeBreak = await BreakSession.findOne({
      employee: employeeId,
      status: 'active',
    });

    if (activeBreak) {
      return res.status(409).json({
        message: 'Cannot resume task timer while an active break is running',
      });
    }

    if (openTimer.status === 'active') {
      return res.status(200).json({
        message: 'Task timer is already active',
        alreadyActive: true,
        taskTimer: formatTaskTimer(openTimer),
      });
    }

    const now = new Date();
    openTimer.status = 'active';
    openTimer.pauseReason = null;
    openTimer.activeSegmentStart = now;
    await openTimer.save();
    const formattedTimer = formatTaskTimer(openTimer, now);

    await emitEmployeeMonitoringUpdate('task_timer_resumed', employeeId, {
      taskTimer: formattedTimer,
    });

    return res.status(200).json({
      message: 'Task timer resumed',
      alreadyActive: false,
      taskTimer: formattedTimer,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/task-timers/stop
 * Stop the employee's open task timer and persist final elapsed duration.
 */
async function stopTaskTimer(req, res, next) {
  try {
    const employeeId = req.user._id;
    const now = new Date();
    const stopped = await stopEmployeeOpenTaskTimer(employeeId, now);

    if (!stopped) {
      return res.status(404).json({ message: 'No open task timer found' });
    }

    await stopped.populate('task', 'title priority status deadline');
    const formattedTimer = formatTaskTimer(stopped, now);

    await emitEmployeeMonitoringUpdate('task_timer_stopped', employeeId, {
      taskTimer: formattedTimer,
    });

    return res.status(200).json({
      message: 'Task timer stopped',
      taskTimer: formattedTimer,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/task-timers/me
 * Return the authenticated employee's open task timer and today's task timer sessions.
 */
async function getMyTaskTimers(req, res, next) {
  try {
    const employeeId = req.user._id;
    const now = new Date();
    const today = getLocalDateString(now);

    const [openTimer, todayTimers] = await Promise.all([
      TaskTimeSession.findOne({
        employee: employeeId,
        status: { $in: ['active', 'paused'] },
      }).populate('task', 'title priority status deadline'),
      TaskTimeSession.find({ employee: employeeId, date: today })
        .populate('task', 'title priority status deadline')
        .sort({ startedAt: -1 }),
    ]);

    const formattedToday = todayTimers.map((t) => formatTaskTimer(t, now));
    const totalElapsedSeconds = formattedToday.reduce((sum, t) => sum + t.elapsedSeconds, 0);

    return res.status(200).json({
      date: today,
      activeTimer: openTimer ? formatTaskTimer(openTimer, now) : null,
      summary: {
        totalTimers: formattedToday.length,
        hasOpenTimer: Boolean(openTimer),
        totalElapsedSeconds,
      },
      todayTimers: formattedToday,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/task-timers
 * Admin-only: view employee task timer sessions with optional filters.
 */
async function getAllTaskTimers(req, res, next) {
  try {
    const { employeeId, taskId, date, status } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.employee = employeeId;
    }

    if (taskId !== undefined && String(taskId).trim() !== '') {
      if (!mongoose.isValidObjectId(taskId)) {
        return res.status(400).json({ message: 'Invalid taskId parameter' });
      }
      filter.task = taskId;
    }

    if (date !== undefined && String(date).trim() !== '') {
      const trimmedDate = String(date).trim();
      if (!DATE_STRING_REGEX.test(trimmedDate)) {
        return res.status(400).json({ message: 'date must be in YYYY-MM-DD format' });
      }
      filter.date = trimmedDate;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!VALID_TIMER_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'status must be active, paused, or completed' });
      }
      filter.status = status;
    }

    const now = new Date();
    const timers = await TaskTimeSession.find(filter)
      .populate('employee', 'name email department role isActive')
      .populate('task', 'title priority status deadline')
      .sort({ startedAt: -1 });

    const formatted = timers.map((t) => formatTaskTimer(t, now));
    return res.status(200).json({
      taskTimers: formatted,
      summary: {
        totalRecords: formatted.length,
        totalElapsedSeconds: formatted.reduce((sum, t) => sum + t.elapsedSeconds, 0),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  startTaskTimer,
  pauseTaskTimer,
  resumeTaskTimer,
  stopTaskTimer,
  getMyTaskTimers,
  getAllTaskTimers,
};
