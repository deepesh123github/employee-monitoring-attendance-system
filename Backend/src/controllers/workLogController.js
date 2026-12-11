const mongoose = require('mongoose');
const WorkLog = require('../models/WorkLog');
const Task = require('../models/Task');
const TaskTimeSession = require('../models/TaskTimeSession');
const User = require('../models/User');
const { emitEmployeeMonitoringUpdate } = require('../services/realtimeMonitoring');
const { notifyActiveAdmins } = require('../services/notificationService');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DURATION_SECONDS = 86400;
const VALID_COMPLETION_STATUSES = ['pending', 'in-progress', 'completed'];

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_STRING_REGEX.test(dateStr.trim())) {
    return false;
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function parseDurationFromBody(body) {
  const { durationSeconds, durationMinutes } = body || {};

  if (durationSeconds !== undefined && durationMinutes !== undefined) {
    return { error: 'Provide either durationSeconds or durationMinutes, not both' };
  }

  if (durationSeconds !== undefined) {
    if (
      typeof durationSeconds !== 'number' ||
      !Number.isFinite(durationSeconds) ||
      !Number.isInteger(durationSeconds)
    ) {
      return { error: 'durationSeconds must be a valid integer' };
    }
    if (durationSeconds <= 0 || durationSeconds > MAX_DURATION_SECONDS) {
      return {
        error: `durationSeconds must be between 1 and ${MAX_DURATION_SECONDS}`,
      };
    }
    return { value: durationSeconds };
  }

  if (durationMinutes !== undefined) {
    if (typeof durationMinutes !== 'number' || !Number.isFinite(durationMinutes)) {
      return { error: 'durationMinutes must be a valid number' };
    }
    const converted = Math.round(durationMinutes * 60);
    if (converted <= 0 || converted > MAX_DURATION_SECONDS) {
      return { error: 'durationMinutes must convert to between 1 and 86400 seconds' };
    }
    return { value: converted };
  }

  return { error: 'durationSeconds or durationMinutes is required' };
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

function formatWorkLog(doc) {
  const taskObj = formatTaskRef(doc.task);
  return {
    id: doc._id,
    employee: formatUserRef(doc.employee),
    task: taskObj,
    taskName: doc.taskName || (taskObj && typeof taskObj === 'object' ? taskObj.title : '') || '',
    taskTimerSession: doc.taskTimerSession ? String(doc.taskTimerSession) : null,
    workDate: doc.workDate,
    startTime: doc.startTime || null,
    endTime: doc.endTime || null,
    completionStatus: doc.completionStatus || 'completed',
    workDescription: doc.workDescription,
    durationSeconds: doc.durationSeconds,
    durationMinutes: Math.round((doc.durationSeconds / 60) * 100) / 100,
    remarks: doc.remarks,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function summarizeWorkLogs(logs) {
  const totalDurationSeconds = logs.reduce((sum, item) => sum + (item.durationSeconds || 0), 0);
  return {
    totalLogs: logs.length,
    totalDurationSeconds,
    totalDurationMinutes: Math.round((totalDurationSeconds / 60) * 100) / 100,
  };
}

function buildDateFilter(query) {
  const { date, startDate, endDate } = query || {};

  if (date !== undefined && String(date).trim() !== '') {
    const trimmedDate = String(date).trim();
    if (!isValidCalendarDate(trimmedDate)) {
      return { error: 'date must be a valid YYYY-MM-DD calendar date' };
    }
    return { filter: trimmedDate };
  }

  const range = {};
  if (startDate !== undefined && String(startDate).trim() !== '') {
    const trimmedStart = String(startDate).trim();
    if (!isValidCalendarDate(trimmedStart)) {
      return { error: 'startDate must be a valid YYYY-MM-DD calendar date' };
    }
    range.$gte = trimmedStart;
  }

  if (endDate !== undefined && String(endDate).trim() !== '') {
    const trimmedEnd = String(endDate).trim();
    if (!isValidCalendarDate(trimmedEnd)) {
      return { error: 'endDate must be a valid YYYY-MM-DD calendar date' };
    }
    range.$lte = trimmedEnd;
  }

  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    return { error: 'startDate cannot be after endDate' };
  }

  return { filter: Object.keys(range).length ? range : undefined };
}

async function resolveAssignedTask(taskId, employeeId) {
  if (taskId === undefined || taskId === null || taskId === '') {
    return null;
  }
  if (!mongoose.isValidObjectId(taskId)) {
    const err = new Error('Invalid taskId');
    err.statusCode = 400;
    throw err;
  }
  const task = await Task.findById(taskId);
  if (!task) {
    const err = new Error('Task not found');
    err.statusCode = 404;
    throw err;
  }
  if (String(task.assignedEmployee) !== String(employeeId)) {
    const err = new Error('You can only log work against tasks assigned to you');
    err.statusCode = 403;
    throw err;
  }
  return task;
}

function parseOptionalDateTime(raw, fieldLabel) {
  if (raw === undefined) return { omitted: true };
  if (raw === null || raw === '') return { value: null };
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return { error: `${fieldLabel} must be a valid timestamp` };
  }
  return { value: parsed };
}

/**
 * POST /api/work-logs
 * Authenticated employee creates a daily work log.
 */
async function createWorkLog(req, res, next) {
  try {
    const employeeId = req.user._id;
    const {
      taskId,
      taskName,
      taskTimerSessionId,
      workDate,
      startTime,
      endTime,
      completionStatus,
      workDescription,
      remarks,
      durationSeconds,
      durationMinutes,
    } = req.body || {};

    if (typeof workDate !== 'string' || !isValidCalendarDate(workDate)) {
      return res.status(400).json({ message: 'workDate must be a valid YYYY-MM-DD calendar date' });
    }

    if (
      typeof workDescription !== 'string' ||
      workDescription.trim().length < 3 ||
      workDescription.trim().length > 2000
    ) {
      return res
        .status(400)
        .json({ message: 'workDescription must be between 3 and 2000 characters' });
    }

    if (taskName !== undefined && typeof taskName !== 'string') {
      return res.status(400).json({ message: 'taskName must be a text value' });
    }
    if (typeof taskName === 'string' && taskName.trim().length > 160) {
      return res.status(400).json({ message: 'taskName cannot exceed 160 characters' });
    }

    const resolvedStatus = completionStatus === undefined ? 'completed' : completionStatus;
    if (!VALID_COMPLETION_STATUSES.includes(resolvedStatus)) {
      return res
        .status(400)
        .json({ message: 'completionStatus must be pending, in-progress, or completed' });
    }

    if (remarks !== undefined && typeof remarks !== 'string') {
      return res.status(400).json({ message: 'remarks must be a text value' });
    }
    if (typeof remarks === 'string' && remarks.trim().length > 1000) {
      return res.status(400).json({ message: 'remarks cannot exceed 1000 characters' });
    }

    const parsedStart = parseOptionalDateTime(startTime, 'startTime');
    if (parsedStart.error) return res.status(400).json({ message: parsedStart.error });
    const parsedEnd = parseOptionalDateTime(endTime, 'endTime');
    if (parsedEnd.error) return res.status(400).json({ message: parsedEnd.error });

    const startDt = parsedStart.omitted ? null : parsedStart.value;
    const endDt = parsedEnd.omitted ? null : parsedEnd.value;

    if (endDt && !startDt) {
      return res.status(400).json({ message: 'startTime is required when endTime is provided' });
    }

    let resolvedDurationSeconds = 0;
    if (startDt && endDt) {
      if (endDt.getTime() <= startDt.getTime()) {
        return res.status(400).json({ message: 'endTime must be after startTime' });
      }
      const computed = Math.floor((endDt.getTime() - startDt.getTime()) / 1000);
      if (computed <= 0 || computed > MAX_DURATION_SECONDS) {
        return res.status(400).json({
          message: 'Duration between startTime and endTime must be between 1 second and 24 hours',
        });
      }
      resolvedDurationSeconds = computed;
    } else if (durationSeconds !== undefined || durationMinutes !== undefined) {
      const durationCheck = parseDurationFromBody(req.body);
      if (durationCheck.error) {
        return res.status(400).json({ message: durationCheck.error });
      }
      resolvedDurationSeconds = durationCheck.value;
    } else if (resolvedStatus === 'completed') {
      return res.status(400).json({
        message: 'Provide startTime and endTime, or a valid duration for completed work logs',
      });
    }

    let resolvedTaskDoc = null;
    try {
      resolvedTaskDoc = await resolveAssignedTask(taskId, employeeId);
    } catch (taskErr) {
      return res.status(taskErr.statusCode || 400).json({ message: taskErr.message });
    }
    let resolvedTaskId = resolvedTaskDoc ? resolvedTaskDoc._id : null;

    let resolvedTimerId = null;
    if (taskTimerSessionId !== undefined && taskTimerSessionId !== null && taskTimerSessionId !== '') {
      if (!mongoose.isValidObjectId(taskTimerSessionId)) {
        return res.status(400).json({ message: 'Invalid taskTimerSessionId' });
      }
      const timerDoc = await TaskTimeSession.findById(taskTimerSessionId);
      if (!timerDoc) {
        return res.status(404).json({ message: 'Task timer session not found' });
      }
      if (String(timerDoc.employee) !== String(employeeId)) {
        return res.status(403).json({ message: 'Access denied to this task timer session' });
      }
      resolvedTimerId = timerDoc._id;
      if (!resolvedTaskId) {
        resolvedTaskId = timerDoc.task;
      }
    }

    const finalTaskName =
      typeof taskName === 'string' && taskName.trim()
        ? taskName.trim()
        : resolvedTaskDoc?.title || '';

    const workLog = await WorkLog.create({
      employee: employeeId,
      task: resolvedTaskId,
      taskName: finalTaskName,
      taskTimerSession: resolvedTimerId,
      workDate: workDate.trim(),
      startTime: startDt,
      endTime: endDt,
      completionStatus: resolvedStatus,
      workDescription: workDescription.trim(),
      durationSeconds: resolvedDurationSeconds,
      remarks: typeof remarks === 'string' ? remarks.trim() : '',
    });

    await workLog.populate('task', 'title priority status deadline');
    const formattedLog = formatWorkLog(workLog);

    await emitEmployeeMonitoringUpdate('work_log_created', employeeId, {
      workLog: formattedLog,
    });

    await notifyActiveAdmins({
      type: 'work_log_submitted',
      title: 'New daily work log submitted',
      message: `${req.user.name || 'An employee'} logged ${formattedLog.durationMinutes} min for ${formattedLog.workDate}.`,
      relatedEntityType: 'WorkLog',
      relatedEntityId: workLog._id,
      dedupeKey: `work_log_submitted:${workLog._id}`,
    });

    return res.status(201).json({
      message: 'Work log created successfully',
      workLog: formattedLog,
    });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * GET /api/work-logs/me
 * Authenticated employee views own daily work logs (all, single date, or date range).
 */
async function getMyWorkLogs(req, res, next) {
  try {
    const employeeId = req.user._id;
    const filter = { employee: employeeId };

    const dateResult = buildDateFilter(req.query);
    if (dateResult.error) {
      return res.status(400).json({ message: dateResult.error });
    }
    if (dateResult.filter !== undefined) {
      filter.workDate = dateResult.filter;
    }

    const { taskId } = req.query || {};
    if (taskId !== undefined && String(taskId).trim() !== '') {
      if (!mongoose.isValidObjectId(taskId)) {
        return res.status(400).json({ message: 'Invalid taskId parameter' });
      }
      filter.task = taskId;
    }

    const logs = await WorkLog.find(filter)
      .populate('task', 'title priority status deadline')
      .sort({ workDate: -1, createdAt: -1 });

    const formatted = logs.map(formatWorkLog);
    return res.status(200).json({
      workLogs: formatted,
      summary: summarizeWorkLogs(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/work-logs/me/:id
 * Authenticated employee views one of their own work logs.
 */
async function getMyWorkLogById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid work log ID' });
    }

    const workLog = await WorkLog.findOne({
      _id: id,
      employee: req.user._id,
    }).populate('task', 'title priority status deadline');

    if (!workLog) {
      return res.status(404).json({ message: 'Work log not found' });
    }

    return res.status(200).json({
      workLog: formatWorkLog(workLog),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/work-logs/me/:id
 * Authenticated employee updates their own work log.
 */
async function updateMyWorkLog(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid work log ID' });
    }

    const workLog = await WorkLog.findOne({
      _id: id,
      employee: req.user._id,
    });

    if (!workLog) {
      return res.status(404).json({ message: 'Work log not found' });
    }

    const {
      taskId,
      taskName,
      workDate,
      startTime,
      endTime,
      completionStatus,
      workDescription,
      remarks,
      durationSeconds,
      durationMinutes,
    } = req.body || {};

    if (workDate !== undefined) {
      if (typeof workDate !== 'string' || !isValidCalendarDate(workDate)) {
        return res.status(400).json({ message: 'workDate must be a valid YYYY-MM-DD calendar date' });
      }
      workLog.workDate = workDate.trim();
    }

    if (workDescription !== undefined) {
      if (
        typeof workDescription !== 'string' ||
        workDescription.trim().length < 3 ||
        workDescription.trim().length > 2000
      ) {
        return res
          .status(400)
          .json({ message: 'workDescription must be between 3 and 2000 characters' });
      }
      workLog.workDescription = workDescription.trim();
    }

    if (taskName !== undefined) {
      if (typeof taskName !== 'string') {
        return res.status(400).json({ message: 'taskName must be a text value' });
      }
      if (taskName.trim().length > 160) {
        return res.status(400).json({ message: 'taskName cannot exceed 160 characters' });
      }
      workLog.taskName = taskName.trim();
    }

    if (completionStatus !== undefined) {
      if (!VALID_COMPLETION_STATUSES.includes(completionStatus)) {
        return res
          .status(400)
          .json({ message: 'completionStatus must be pending, in-progress, or completed' });
      }
      workLog.completionStatus = completionStatus;
    }

    if (remarks !== undefined) {
      if (typeof remarks !== 'string') {
        return res.status(400).json({ message: 'remarks must be a text value' });
      }
      if (remarks.trim().length > 1000) {
        return res.status(400).json({ message: 'remarks cannot exceed 1000 characters' });
      }
      workLog.remarks = remarks.trim();
    }

    const parsedStart = parseOptionalDateTime(startTime, 'startTime');
    if (parsedStart.error) return res.status(400).json({ message: parsedStart.error });
    const parsedEnd = parseOptionalDateTime(endTime, 'endTime');
    if (parsedEnd.error) return res.status(400).json({ message: parsedEnd.error });

    if (!parsedStart.omitted) workLog.startTime = parsedStart.value;
    if (!parsedEnd.omitted) workLog.endTime = parsedEnd.value;

    if (workLog.endTime && !workLog.startTime) {
      return res.status(400).json({ message: 'startTime is required when endTime is provided' });
    }

    if (workLog.startTime && workLog.endTime) {
      if (workLog.endTime.getTime() <= workLog.startTime.getTime()) {
        return res.status(400).json({ message: 'endTime must be after startTime' });
      }
      const computed = Math.floor((workLog.endTime.getTime() - workLog.startTime.getTime()) / 1000);
      if (computed <= 0 || computed > MAX_DURATION_SECONDS) {
        return res.status(400).json({
          message: 'Duration between startTime and endTime must be between 1 second and 24 hours',
        });
      }
      workLog.durationSeconds = computed;
    } else if (durationSeconds !== undefined || durationMinutes !== undefined) {
      const durationCheck = parseDurationFromBody({ durationSeconds, durationMinutes });
      if (durationCheck.error) {
        return res.status(400).json({ message: durationCheck.error });
      }
      workLog.durationSeconds = durationCheck.value;
    }

    if ((workLog.completionStatus || 'completed') === 'completed' && workLog.durationSeconds <= 0) {
      return res.status(400).json({
        message: 'Completed work logs must have a positive duration or valid startTime and endTime',
      });
    }

    if (taskId !== undefined) {
      try {
        const resolvedTaskDoc = await resolveAssignedTask(taskId, req.user._id);
        workLog.task = resolvedTaskDoc ? resolvedTaskDoc._id : null;
        if (resolvedTaskDoc && taskName === undefined && !workLog.taskName) {
          workLog.taskName = resolvedTaskDoc.title;
        }
      } catch (taskErr) {
        return res.status(taskErr.statusCode || 400).json({ message: taskErr.message });
      }
    }

    await workLog.save();
    await workLog.populate('task', 'title priority status deadline');
    const formattedLog = formatWorkLog(workLog);

    await emitEmployeeMonitoringUpdate('work_log_updated', req.user._id, {
      workLog: formattedLog,
    });

    return res.status(200).json({
      message: 'Work log updated successfully',
      workLog: formattedLog,
    });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * GET /api/work-logs
 * Admin-only: view all employee work logs with employee, task, and date/range filters.
 */
async function getAllWorkLogs(req, res, next) {
  try {
    const { employeeId, taskId } = req.query || {};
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

    const dateResult = buildDateFilter(req.query);
    if (dateResult.error) {
      return res.status(400).json({ message: dateResult.error });
    }
    if (dateResult.filter !== undefined) {
      filter.workDate = dateResult.filter;
    }

    const logs = await WorkLog.find(filter)
      .populate('employee', 'name email department role isActive')
      .populate('task', 'title priority status deadline')
      .sort({ workDate: -1, createdAt: -1 });

    const formatted = logs.map(formatWorkLog);
    return res.status(200).json({
      workLogs: formatted,
      summary: summarizeWorkLogs(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/work-logs/summary/:employeeId
 * Admin-only: view daily work summary (logs + completed task timer totals) for an employee.
 */
async function getEmployeeDailyWorkSummary(req, res, next) {
  try {
    const { employeeId } = req.params;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await User.findOne({ _id: employeeId, role: 'employee' }).select(
      'name email department role isActive'
    );
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const dateResult = buildDateFilter(req.query);
    if (dateResult.error) {
      return res.status(400).json({ message: dateResult.error });
    }

    const logFilter = { employee: employee._id };
    const timerFilter = { employee: employee._id };
    if (dateResult.filter !== undefined) {
      logFilter.workDate = dateResult.filter;
      timerFilter.date = dateResult.filter;
    }

    const [logs, timers] = await Promise.all([
      WorkLog.find(logFilter).sort({ workDate: -1, createdAt: -1 }),
      TaskTimeSession.find(timerFilter).sort({ date: -1, startedAt: -1 }),
    ]);

    const byDate = new Map();
    function ensureDay(dateKey) {
      if (!byDate.has(dateKey)) {
        byDate.set(dateKey, {
          date: dateKey,
          logCount: 0,
          loggedDurationSeconds: 0,
          trackedTaskSeconds: 0,
        });
      }
      return byDate.get(dateKey);
    }

    for (const log of logs) {
      const day = ensureDay(log.workDate);
      day.logCount += 1;
      day.loggedDurationSeconds += log.durationSeconds || 0;
    }

    for (const timer of timers) {
      const day = ensureDay(timer.date);
      day.trackedTaskSeconds += timer.accumulatedSeconds || 0;
    }

    const dailySummary = Array.from(byDate.values())
      .sort((a, b) => (a.date < b.date ? 1 : -1))
      .map((item) => ({
        ...item,
        loggedDurationMinutes: Math.round((item.loggedDurationSeconds / 60) * 100) / 100,
        trackedTaskMinutes: Math.round((item.trackedTaskSeconds / 60) * 100) / 100,
      }));

    return res.status(200).json({
      employee: formatUserRef(employee),
      dailySummary,
      overallSummary: {
        ...summarizeWorkLogs(logs),
        totalTrackedTaskSeconds: timers.reduce((sum, t) => sum + (t.accumulatedSeconds || 0), 0),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createWorkLog,
  getMyWorkLogs,
  getMyWorkLogById,
  updateMyWorkLog,
  getAllWorkLogs,
  getEmployeeDailyWorkSummary,
};
