const mongoose = require('mongoose');
const BreakSession = require('../models/BreakSession');
const Holiday = require('../models/Holiday');
const InactivityPeriod = require('../models/InactivityPeriod');
const LeaveRequest = require('../models/LeaveRequest');
const Task = require('../models/Task');
const TaskTimeSession = require('../models/TaskTimeSession');
const User = require('../models/User');
const WorkLog = require('../models/WorkLog');
const WorkSession = require('../models/WorkSession');
const { getAllEmployeesLiveStatus } = require('../services/realtimeMonitoring');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_ATTENDANCE_FILTERS = [
  'all',
  'present',
  'active',
  'paused',
  'completed',
  'on_leave',
  'full-day',
  'half-day',
  'holiday',
  'absent',
];
const VALID_LEAVE_STATUSES = ['all', 'pending', 'approved', 'rejected'];
const VALID_LEAVE_TYPES = ['all', 'full-day', 'half-day'];
const VALID_TASK_STATUSES = ['all', 'pending', 'in-progress', 'completed'];
const VALID_TASK_PRIORITIES = ['all', 'low', 'medium', 'high'];
const VALID_BREAK_REPORT_STATUSES = ['all', 'active', 'completed'];
const VALID_IDLE_REPORT_STATUSES = ['all', 'active', 'resolved'];

function normalizeTaskStatusFilter(status) {
  if (typeof status !== 'string') return status;
  const trimmed = status.trim();
  return trimmed === 'assigned' ? 'pending' : trimmed;
}

function formatTaskStatus(status) {
  return status === 'assigned' ? 'pending' : status;
}

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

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

function toDayBoundary(dateStr, endOfDay = false) {
  const [year, month, day] = dateStr.split('-').map(Number);
  if (endOfDay) {
    return new Date(year, month - 1, day, 23, 59, 59, 999);
  }
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

function calculateDurationSeconds(startTime, endTime) {
  const startMs = new Date(startTime).getTime();
  const endMs = new Date(endTime).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 1000);
}

function resolveDateParams(query, { defaultToToday = false } = {}) {
  const { date, startDate, endDate } = query || {};

  if (date !== undefined && String(date).trim() !== '') {
    const trimmed = String(date).trim();
    if (!isValidCalendarDate(trimmed)) {
      return { error: 'date must be a valid YYYY-MM-DD calendar date' };
    }
    return {
      dateFilter: trimmed,
      startDateStr: trimmed,
      endDateStr: trimmed,
      isSingleDate: true,
      startBoundary: toDayBoundary(trimmed, false),
      endBoundary: toDayBoundary(trimmed, true),
    };
  }

  const hasStart = startDate !== undefined && String(startDate).trim() !== '';
  const hasEnd = endDate !== undefined && String(endDate).trim() !== '';

  if (hasStart || hasEnd) {
    const range = {};
    let startStr = null;
    let endStr = null;

    if (hasStart) {
      startStr = String(startDate).trim();
      if (!isValidCalendarDate(startStr)) {
        return { error: 'startDate must be a valid YYYY-MM-DD calendar date' };
      }
      range.$gte = startStr;
    }

    if (hasEnd) {
      endStr = String(endDate).trim();
      if (!isValidCalendarDate(endStr)) {
        return { error: 'endDate must be a valid YYYY-MM-DD calendar date' };
      }
      range.$lte = endStr;
    }

    if (startStr && endStr && startStr > endStr) {
      return { error: 'startDate cannot be after endDate' };
    }

    return {
      dateFilter: range,
      startDateStr: startStr,
      endDateStr: endStr,
      isSingleDate: Boolean(startStr && endStr && startStr === endStr),
      startBoundary: startStr ? toDayBoundary(startStr, false) : null,
      endBoundary: endStr ? toDayBoundary(endStr, true) : null,
    };
  }

  if (defaultToToday) {
    const today = getLocalDateString();
    return {
      dateFilter: today,
      startDateStr: today,
      endDateStr: today,
      isSingleDate: true,
      startBoundary: toDayBoundary(today, false),
      endBoundary: toDayBoundary(today, true),
    };
  }

  return {
    dateFilter: undefined,
    startDateStr: null,
    endDateStr: null,
    isSingleDate: false,
    startBoundary: null,
    endBoundary: null,
  };
}

function formatUserSafe(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc.email) {
    return userDoc ? String(userDoc) : null;
  }
  return {
    id: String(userDoc._id),
    name: userDoc.name,
    email: userDoc.email,
    department: userDoc.department || '',
    role: userDoc.role,
    isActive: userDoc.isActive,
  };
}

function sumOpenOrClosedRecords(records, now) {
  return records.reduce((sum, item) => {
    if (item.status === 'active') {
      return sum + calculateDurationSeconds(item.startTime, now);
    }
    return sum + (item.durationSeconds || 0);
  }, 0);
}

async function computeMetricsForSessions(sessions, now = new Date()) {
  if (!sessions.length) {
    return new Map();
  }

  const sessionIds = sessions.map((s) => s._id);
  const [inactivityList, breakList] = await Promise.all([
    InactivityPeriod.find({ workSession: { $in: sessionIds } }),
    BreakSession.find({ workSession: { $in: sessionIds } }),
  ]);

  const inactBySession = new Map();
  for (const item of inactivityList) {
    const key = String(item.workSession);
    if (!inactBySession.has(key)) inactBySession.set(key, []);
    inactBySession.get(key).push(item);
  }

  const breaksBySession = new Map();
  for (const item of breakList) {
    const key = String(item.workSession);
    if (!breaksBySession.has(key)) breaksBySession.set(key, []);
    breaksBySession.get(key).push(item);
  }

  const metricsMap = new Map();
  for (const session of sessions) {
    const key = String(session._id);
    if (session.status === 'completed') {
      const inactivitySeconds = session.inactivitySeconds || 0;
      const breakSeconds = session.breakSeconds || 0;
      const grossDurationSeconds =
        session.grossDurationSeconds > 0
          ? session.grossDurationSeconds
          : session.endTime
            ? calculateDurationSeconds(session.startTime, session.endTime)
            : session.durationSeconds || 0;
      const netWorkDurationSeconds = session.durationSeconds || 0;
      metricsMap.set(key, {
        grossDurationSeconds,
        inactivitySeconds,
        breakSeconds,
        netWorkDurationSeconds,
      });
    } else {
      const grossDurationSeconds = calculateDurationSeconds(session.startTime, now);
      const inactivitySeconds = sumOpenOrClosedRecords(inactBySession.get(key) || [], now);
      const breakSeconds = sumOpenOrClosedRecords(breaksBySession.get(key) || [], now);
      const netWorkDurationSeconds = Math.max(
        0,
        grossDurationSeconds - inactivitySeconds - breakSeconds
      );
      metricsMap.set(key, {
        grossDurationSeconds,
        inactivitySeconds,
        breakSeconds,
        netWorkDurationSeconds,
      });
    }
  }

  return metricsMap;
}

/**
 * GET /api/reports/dashboard-summary
 * Admin-only: overall summary cards for a selected date or date range (defaults to today).
 */
async function getDashboardSummary(req, res, next) {
  try {
    const resolved = resolveDateParams(req.query, { defaultToToday: true });
    if (resolved.error) {
      return res.status(400).json({ message: resolved.error });
    }

    const now = new Date();
    const today = getLocalDateString(now);

    const sessionQuery = resolved.dateFilter ? { date: resolved.dateFilter } : {};
    const breakQuery = resolved.dateFilter ? { date: resolved.dateFilter } : {};
    const inactQuery = resolved.dateFilter ? { date: resolved.dateFilter } : {};
    const approvedLeaveQuery = resolved.dateFilter
      ? { leaveDate: resolved.dateFilter, status: 'approved' }
      : { status: 'approved' };
    const holidayQuery = resolved.dateFilter
      ? { date: resolved.dateFilter, isActive: true }
      : { isActive: true };

    const [
      employees,
      sessions,
      breaksInRange,
      inactivityInRange,
      openActiveSessionsNow,
      pendingLeaveRequests,
      approvedLeavesInRange,
      holidaysInRange,
      tasks,
    ] = await Promise.all([
      User.find({ role: 'employee' }).select('_id isActive'),
      WorkSession.find(sessionQuery),
      BreakSession.find(breakQuery),
      InactivityPeriod.find(inactQuery),
      WorkSession.find({ status: 'active' }).select('employee'),
      LeaveRequest.countDocuments({ status: 'pending' }),
      LeaveRequest.find(approvedLeaveQuery).select('employee leaveDate leaveType'),
      Holiday.find(holidayQuery).select('name date'),
      Task.find({}).select('status'),
    ]);

    const activeEmployeeIds = new Set(
      employees.filter((e) => e.isActive).map((e) => String(e._id))
    );
    const metricsMap = await computeMetricsForSessions(sessions, now);

    const presentEmployeeIds = new Set();
    let totalWorkDurationSeconds = 0;

    for (const session of sessions) {
      presentEmployeeIds.add(String(session.employee));
      const m = metricsMap.get(String(session._id));
      totalWorkDurationSeconds += m ? m.netWorkDurationSeconds : 0;
    }

    const totalBreakDurationSeconds = sumOpenOrClosedRecords(breaksInRange, now);
    const totalInactivityDurationSeconds = sumOpenOrClosedRecords(inactivityInRange, now);

    const currentlyWorkingEmployeeIds = new Set(
      openActiveSessionsNow.map((s) => String(s.employee))
    );

    const approvedLeaveEmployeeIds = new Set(
      approvedLeavesInRange.map((l) => String(l.employee))
    );
    const holidayDateSet = new Set(holidaysInRange.map((h) => h.date));
    const isSingleDateHoliday = Boolean(
      resolved.isSingleDate && holidayDateSet.has(resolved.startDateStr)
    );

    // Absent count is genuinely calculable only for a single non-holiday date that is today or in the past.
    let absentEmployees = null;
    let onApprovedLeaveEmployees = approvedLeaveEmployeeIds.size;
    if (resolved.isSingleDate && resolved.startDateStr <= today) {
      if (isSingleDateHoliday) {
        absentEmployees = 0;
      } else {
        let absentCount = 0;
        for (const empId of activeEmployeeIds) {
          if (!presentEmployeeIds.has(empId) && !approvedLeaveEmployeeIds.has(empId)) {
            absentCount += 1;
          }
        }
        absentEmployees = absentCount;
      }
    }

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
        isSingleDate: resolved.isSingleDate,
      },
      summary: {
        totalEmployees: employees.length,
        activeEmployees: activeEmployeeIds.size,
        presentEmployees: presentEmployeeIds.size,
        absentEmployees,
        onApprovedLeaveEmployees,
        holidayCount: holidaysInRange.length,
        isHoliday: resolved.isSingleDate ? isSingleDateHoliday : holidaysInRange.length > 0,
        holidayNames: holidaysInRange.map((h) => h.name),
        employeesCurrentlyWorking: currentlyWorkingEmployeeIds.size,
        totalWorkDurationSeconds,
        totalBreakDurationSeconds,
        totalInactivityDurationSeconds,
        pendingLeaveRequests,
        tasksPending: tasks.filter((t) => t.status === 'pending' || t.status === 'assigned').length,
        tasksInProgress: tasks.filter((t) => t.status === 'in-progress').length,
        tasksCompleted: tasks.filter((t) => t.status === 'completed').length,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/attendance
 * Admin-only: attendance records derived from WorkSession and approved LeaveRequest data.
 */
async function getAttendanceReport(req, res, next) {
  try {
    const resolved = resolveDateParams(req.query, { defaultToToday: true });
    if (resolved.error) {
      return res.status(400).json({ message: resolved.error });
    }

    const { employeeId, status } = req.query || {};
    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
    }

    const resolvedStatus = status && String(status).trim() ? String(status).trim() : 'all';
    if (!VALID_ATTENDANCE_FILTERS.includes(resolvedStatus)) {
      return res.status(400).json({
        message:
          'status must be all, present, active, paused, completed, on_leave, full-day, half-day, holiday, or absent',
      });
    }

    const employeeFilter = { role: 'employee' };
    if (employeeId && String(employeeId).trim()) {
      employeeFilter._id = employeeId;
    }

    const sessionFilter = {};
    if (resolved.dateFilter) sessionFilter.date = resolved.dateFilter;
    if (employeeId && String(employeeId).trim()) sessionFilter.employee = employeeId;

    const leaveFilter = { status: 'approved' };
    if (resolved.dateFilter) leaveFilter.leaveDate = resolved.dateFilter;
    if (employeeId && String(employeeId).trim()) leaveFilter.employee = employeeId;

    const holidayFilter = { isActive: true };
    if (resolved.dateFilter) holidayFilter.date = resolved.dateFilter;

    const now = new Date();
    const today = getLocalDateString(now);

    const [employees, sessions, approvedLeaves, holidays] = await Promise.all([
      User.find(employeeFilter).select('name email department role isActive').sort({ name: 1 }),
      WorkSession.find(sessionFilter)
        .populate('employee', 'name email department role isActive')
        .sort({ date: -1, startTime: -1 }),
      LeaveRequest.find(leaveFilter).populate('employee', 'name email department role isActive'),
      Holiday.find(holidayFilter).select('name date description').sort({ date: -1 }),
    ]);

    const metricsMap = await computeMetricsForSessions(sessions, now);

    const holidayByDate = new Map();
    for (const h of holidays) {
      holidayByDate.set(h.date, h);
    }

    const leaveMap = new Map();
    for (const leave of approvedLeaves) {
      const empId = String(leave.employee?._id || leave.employee);
      leaveMap.set(`${empId}_${leave.leaveDate}`, leave);
    }

    const matchedLeaveKeys = new Set();
    const presentEmpDates = new Set();

    let records = sessions.map((session) => {
      const m = metricsMap.get(String(session._id));
      const empId = String(session.employee?._id || session.employee);
      const empDateKey = `${empId}_${session.date}`;
      presentEmpDates.add(empDateKey);

      const sameDayLeave = leaveMap.get(empDateKey) || null;
      if (sameDayLeave) {
        matchedLeaveKeys.add(empDateKey);
      }

      const sameDayHoliday = holidayByDate.get(session.date) || null;
      const leaveType = sameDayLeave ? sameDayLeave.leaveType : null;
      const attendanceLabel =
        leaveType === 'half-day'
          ? 'Present + Half-Day Leave'
          : leaveType === 'full-day'
            ? 'Present (Full-Day Leave Approved)'
            : sameDayHoliday
              ? `Present (Holiday: ${sameDayHoliday.name})`
              : 'Present';

      return {
        recordId: String(session._id),
        employee: formatUserSafe(session.employee),
        date: session.date,
        attendanceStatus: 'present',
        attendanceLabel,
        leaveType,
        holidayName: sameDayHoliday ? sameDayHoliday.name : null,
        sessionStatus: session.status,
        loginTime: session.startTime,
        logoutTime: session.endTime,
        grossDurationSeconds: m.grossDurationSeconds,
        breakDurationSeconds: m.breakSeconds,
        inactivityDurationSeconds: m.inactivitySeconds,
        workDurationSeconds: m.netWorkDurationSeconds,
      };
    });

    // Include holiday records for active employees who did not work on an active Holiday in the queried range.
    for (const holiday of holidays) {
      for (const emp of employees) {
        if (!emp.isActive) continue;
        const empId = String(emp._id);
        const empDateKey = `${empId}_${holiday.date}`;
        if (presentEmpDates.has(empDateKey)) {
          continue;
        }
        records.push({
          recordId: `holiday_${holiday._id}_${empId}`,
          employee: formatUserSafe(emp),
          date: holiday.date,
          attendanceStatus: 'holiday',
          attendanceLabel: 'Holiday',
          leaveType: null,
          holidayName: holiday.name,
          sessionStatus: holiday.name,
          loginTime: null,
          logoutTime: null,
          grossDurationSeconds: 0,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
          workDurationSeconds: 0,
        });
      }
    }

    // Include approved full-day and half-day leaves with no same-day WorkSession (and not a Holiday) across single dates and ranges.
    for (const leave of approvedLeaves) {
      const empId = String(leave.employee?._id || leave.employee);
      const leaveKey = `${empId}_${leave.leaveDate}`;
      if (matchedLeaveKeys.has(leaveKey) || holidayByDate.has(leave.leaveDate)) {
        continue;
      }
      records.push({
        recordId: `leave_${leave._id}`,
        employee: formatUserSafe(leave.employee),
        date: leave.leaveDate,
        attendanceStatus: 'on_leave',
        attendanceLabel: leave.leaveType === 'half-day' ? 'Half-Day Leave' : 'Full-Day Leave',
        leaveType: leave.leaveType,
        holidayName: null,
        sessionStatus: leave.leaveType,
        loginTime: null,
        logoutTime: null,
        grossDurationSeconds: 0,
        breakDurationSeconds: 0,
        inactivityDurationSeconds: 0,
        workDurationSeconds: 0,
      });
    }

    // For a single non-holiday date (<= today), include explicit absent entries for active employees with neither session nor approved leave.
    if (resolved.isSingleDate && resolved.startDateStr <= today && !holidayByDate.has(resolved.startDateStr)) {
      const targetDate = resolved.startDateStr;
      for (const emp of employees) {
        const empId = String(emp._id);
        if (!emp.isActive) continue;
        const key = `${empId}_${targetDate}`;
        if (presentEmpDates.has(key) || leaveMap.has(key)) {
          continue;
        }
        records.push({
          recordId: `absent_${empId}_${targetDate}`,
          employee: formatUserSafe(emp),
          date: targetDate,
          attendanceStatus: 'absent',
          attendanceLabel: 'Absent',
          leaveType: null,
          holidayName: null,
          sessionStatus: null,
          loginTime: null,
          logoutTime: null,
          grossDurationSeconds: 0,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
          workDurationSeconds: 0,
        });
      }
    }

    records.sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      const nameA = a.employee?.name || '';
      const nameB = b.employee?.name || '';
      return nameA.localeCompare(nameB);
    });

    if (resolvedStatus !== 'all') {
      records = records.filter((rec) => {
        if (['active', 'paused', 'completed'].includes(resolvedStatus)) {
          return rec.sessionStatus === resolvedStatus;
        }
        if (resolvedStatus === 'on_leave') {
          return rec.attendanceStatus === 'on_leave' || Boolean(rec.leaveType);
        }
        if (resolvedStatus === 'full-day' || resolvedStatus === 'half-day') {
          return rec.leaveType === resolvedStatus;
        }
        return rec.attendanceStatus === resolvedStatus;
      });
    }

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
        isSingleDate: resolved.isSingleDate,
      },
      records,
      summary: {
        totalRecords: records.length,
        presentCount: records.filter((r) => r.attendanceStatus === 'present').length,
        onLeaveCount: records.filter((r) => r.attendanceStatus === 'on_leave' || Boolean(r.leaveType)).length,
        fullDayLeaveCount: records.filter((r) => r.leaveType === 'full-day').length,
        halfDayLeaveCount: records.filter((r) => r.leaveType === 'half-day').length,
        holidayCount: records.filter((r) => r.attendanceStatus === 'holiday').length,
        absentCount: records.filter((r) => r.attendanceStatus === 'absent').length,
        totalWorkDurationSeconds: records.reduce((s, r) => s + r.workDurationSeconds, 0),
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/work-hours
 * Admin-only: daily employee work-hours breakdown (session gross, breaks, inactivity, net work).
 */
async function getWorkHoursReport(req, res, next) {
  try {
    const resolved = resolveDateParams(req.query, { defaultToToday: false });
    if (resolved.error) {
      return res.status(400).json({ message: resolved.error });
    }

    const { employeeId } = req.query || {};
    const filter = {};
    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.employee = employeeId;
    }
    if (resolved.dateFilter) {
      filter.date = resolved.dateFilter;
    }

    const now = new Date();
    const sessions = await WorkSession.find(filter)
      .populate('employee', 'name email department role isActive')
      .sort({ date: -1, startTime: -1 });

    const metricsMap = await computeMetricsForSessions(sessions, now);

    const groupedByEmployeeDate = new Map();
    const dailyTotalsMap = new Map();

    for (const session of sessions) {
      const m = metricsMap.get(String(session._id));
      const empId = String(session.employee?._id || session.employee);
      const groupKey = `${empId}_${session.date}`;

      if (!groupedByEmployeeDate.has(groupKey)) {
        groupedByEmployeeDate.set(groupKey, {
          employee: formatUserSafe(session.employee),
          workDate: session.date,
          sessionCount: 0,
          workSessionDurationSeconds: 0,
          netWorkDurationSeconds: 0,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
        });
      }

      const row = groupedByEmployeeDate.get(groupKey);
      row.sessionCount += 1;
      row.workSessionDurationSeconds += m.grossDurationSeconds;
      row.netWorkDurationSeconds += m.netWorkDurationSeconds;
      row.breakDurationSeconds += m.breakSeconds;
      row.inactivityDurationSeconds += m.inactivitySeconds;

      if (!dailyTotalsMap.has(session.date)) {
        dailyTotalsMap.set(session.date, {
          workDate: session.date,
          employeeIds: new Set(),
          sessionCount: 0,
          workSessionDurationSeconds: 0,
          netWorkDurationSeconds: 0,
          breakDurationSeconds: 0,
          inactivityDurationSeconds: 0,
        });
      }

      const dayRow = dailyTotalsMap.get(session.date);
      dayRow.employeeIds.add(empId);
      dayRow.sessionCount += 1;
      dayRow.workSessionDurationSeconds += m.grossDurationSeconds;
      dayRow.netWorkDurationSeconds += m.netWorkDurationSeconds;
      dayRow.breakDurationSeconds += m.breakSeconds;
      dayRow.inactivityDurationSeconds += m.inactivitySeconds;
    }

    const records = Array.from(groupedByEmployeeDate.values()).sort((a, b) =>
      a.workDate < b.workDate ? 1 : -1
    );

    const dailyTotals = Array.from(dailyTotalsMap.values())
      .map((d) => ({
        workDate: d.workDate,
        employeeCount: d.employeeIds.size,
        sessionCount: d.sessionCount,
        workSessionDurationSeconds: d.workSessionDurationSeconds,
        netWorkDurationSeconds: d.netWorkDurationSeconds,
        breakDurationSeconds: d.breakDurationSeconds,
        inactivityDurationSeconds: d.inactivityDurationSeconds,
      }))
      .sort((a, b) => (a.workDate < b.workDate ? 1 : -1));

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
      },
      records,
      dailyTotals,
      overallSummary: {
        totalRecords: records.length,
        totalWorkSessionDurationSeconds: records.reduce(
          (s, r) => s + r.workSessionDurationSeconds,
          0
        ),
        totalNetWorkDurationSeconds: records.reduce((s, r) => s + r.netWorkDurationSeconds, 0),
        totalBreakDurationSeconds: records.reduce((s, r) => s + r.breakDurationSeconds, 0),
        totalInactivityDurationSeconds: records.reduce(
          (s, r) => s + r.inactivityDurationSeconds,
          0
        ),
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/leaves
 * Admin-only: leave report with date range, employee, and status filters.
 */
async function getLeaveReport(req, res, next) {
  try {
    const resolved = resolveDateParams(req.query, { defaultToToday: false });
    if (resolved.error) {
      return res.status(400).json({ message: resolved.error });
    }

    const { employeeId, status, leaveType } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.employee = employeeId;
    }

    if (resolved.dateFilter) {
      filter.leaveDate = resolved.dateFilter;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!VALID_LEAVE_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'status must be pending, approved, or rejected' });
      }
      filter.status = status;
    }

    if (leaveType !== undefined && String(leaveType).trim() !== '' && leaveType !== 'all') {
      if (!VALID_LEAVE_TYPES.includes(leaveType)) {
        return res.status(400).json({ message: 'leaveType must be full-day or half-day' });
      }
      filter.leaveType = leaveType;
    }

    const leaves = await LeaveRequest.find(filter)
      .populate('employee', 'name email department role isActive')
      .populate('reviewedBy', 'name email department role isActive')
      .sort({ leaveDate: -1, createdAt: -1 });

    const records = leaves.map((doc) => ({
      id: String(doc._id),
      employee: formatUserSafe(doc.employee),
      leaveDate: doc.leaveDate,
      leaveType: doc.leaveType,
      reason: doc.reason,
      status: doc.status,
      reviewedBy: formatUserSafe(doc.reviewedBy),
      reviewedAt: doc.reviewedAt,
      adminRemark: doc.adminRemark || '',
      createdAt: doc.createdAt,
    }));

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
      },
      records,
      summary: {
        total: records.length,
        pending: records.filter((r) => r.status === 'pending').length,
        approved: records.filter((r) => r.status === 'approved').length,
        rejected: records.filter((r) => r.status === 'rejected').length,
        fullDay: records.filter((r) => r.leaveType === 'full-day').length,
        halfDay: records.filter((r) => r.leaveType === 'half-day').length,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/tasks
 * Admin-only: task completion report with tracked TaskTimeSession durations.
 */
async function getTaskReport(req, res, next) {
  try {
    const resolved = resolveDateParams(req.query, { defaultToToday: false });
    if (resolved.error) {
      return res.status(400).json({ message: resolved.error });
    }

    const { employeeId, status, priority } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.assignedEmployee = employeeId;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      const normalizedStatus = normalizeTaskStatusFilter(status);
      if (!VALID_TASK_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({ message: 'status must be pending, in-progress, or completed' });
      }
      filter.status =
        normalizedStatus === 'pending' ? { $in: ['pending', 'assigned'] } : normalizedStatus;
    }

    if (priority !== undefined && String(priority).trim() !== '' && priority !== 'all') {
      if (!VALID_TASK_PRIORITIES.includes(priority)) {
        return res.status(400).json({ message: 'priority must be low, medium, or high' });
      }
      filter.priority = priority;
    }

    if (resolved.startBoundary || resolved.endBoundary) {
      filter.createdAt = {};
      if (resolved.startBoundary) filter.createdAt.$gte = resolved.startBoundary;
      if (resolved.endBoundary) filter.createdAt.$lte = resolved.endBoundary;
    }

    const now = new Date();
    const tasks = await Task.find(filter)
      .populate('assignedEmployee', 'name email department role isActive')
      .populate('assignedBy', 'name email department role isActive')
      .sort({ deadline: 1, createdAt: -1 });

    const taskIds = tasks.map((t) => t._id);
    const timers = taskIds.length
      ? await TaskTimeSession.find({ task: { $in: taskIds } })
      : [];

    const durationByTask = new Map();
    for (const timer of timers) {
      const key = String(timer.task);
      const liveSlice =
        timer.status === 'active' && timer.activeSegmentStart
          ? calculateDurationSeconds(timer.activeSegmentStart, now)
          : 0;
      const total = (timer.accumulatedSeconds || 0) + liveSlice;
      durationByTask.set(key, (durationByTask.get(key) || 0) + total);
    }

    const records = tasks.map((task) => ({
      id: String(task._id),
      title: task.title,
      assignedEmployee: formatUserSafe(task.assignedEmployee),
      assignedBy: formatUserSafe(task.assignedBy),
      priority: task.priority,
      deadline: task.deadline,
      status: formatTaskStatus(task.status),
      createdAt: task.createdAt,
      completedAt: task.completedAt || null,
      trackedDurationSeconds: durationByTask.get(String(task._id)) || 0,
    }));

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
      },
      records,
      summary: {
        total: records.length,
        pending: records.filter((r) => r.status === 'pending').length,
        inProgress: records.filter((r) => r.status === 'in-progress').length,
        completed: records.filter((r) => r.status === 'completed').length,
        totalTrackedTaskSeconds: records.reduce((s, r) => s + r.trackedDurationSeconds, 0),
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/daily-summary
 * Admin-only: unified daily summary keeping WorkSession, WorkLog, and TaskTimeSession durations distinct.
 */
async function getDailySummaryReport(req, res, next) {
  try {
    const resolved = resolveDateParams(req.query, { defaultToToday: true });
    if (resolved.error) {
      return res.status(400).json({ message: resolved.error });
    }

    const { employeeId } = req.query || {};
    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
    }

    const empFilter = employeeId && String(employeeId).trim() ? { employee: employeeId } : {};
    const taskFilter =
      employeeId && String(employeeId).trim() ? { assignedEmployee: employeeId } : {};

    const sessionQuery = { ...empFilter, ...(resolved.dateFilter ? { date: resolved.dateFilter } : {}) };
    const workLogQuery = {
      ...empFilter,
      ...(resolved.dateFilter ? { workDate: resolved.dateFilter } : {}),
    };
    const breakQuery = { ...empFilter, ...(resolved.dateFilter ? { date: resolved.dateFilter } : {}) };
    const inactQuery = { ...empFilter, ...(resolved.dateFilter ? { date: resolved.dateFilter } : {}) };
    const timerQuery = { ...empFilter, ...(resolved.dateFilter ? { date: resolved.dateFilter } : {}) };

    const now = new Date();
    const [sessions, workLogs, breaks, inactivityPeriods, taskTimers, tasks, employees] =
      await Promise.all([
        WorkSession.find(sessionQuery).populate('employee', 'name email department role isActive'),
        WorkLog.find(workLogQuery).populate('employee', 'name email department role isActive'),
        BreakSession.find(breakQuery).populate('employee', 'name email department role isActive'),
        InactivityPeriod.find(inactQuery).populate('employee', 'name email department role isActive'),
        TaskTimeSession.find(timerQuery).populate('employee', 'name email department role isActive'),
        Task.find(taskFilter).select('status'),
        User.find(
          employeeId && String(employeeId).trim()
            ? { _id: employeeId, role: 'employee' }
            : { role: 'employee' }
        ).select('name email department role isActive'),
      ]);

    const metricsMap = await computeMetricsForSessions(sessions, now);

    const perEmployeeMap = new Map();
    function ensureEmpRow(empDocOrId) {
      const key = String(empDocOrId?._id || empDocOrId);
      if (!perEmployeeMap.has(key)) {
        perEmployeeMap.set(key, {
          employee: formatUserSafe(empDocOrId),
          workSessionCount: 0,
          workSessionGrossDurationSeconds: 0,
          workSessionNetDurationSeconds: 0,
          workLogCount: 0,
          recordedWorkLogDurationSeconds: 0,
          breakCount: 0,
          breakDurationSeconds: 0,
          inactivityCount: 0,
          inactivityDurationSeconds: 0,
          taskTimerCount: 0,
          trackedTaskDurationSeconds: 0,
        });
      }
      return perEmployeeMap.get(key);
    }

    for (const emp of employees) {
      ensureEmpRow(emp);
    }

    let workSessionGrossDurationSeconds = 0;
    let workSessionNetDurationSeconds = 0;

    for (const s of sessions) {
      const m = metricsMap.get(String(s._id));
      const row = ensureEmpRow(s.employee);
      row.workSessionCount += 1;
      row.workSessionGrossDurationSeconds += m.grossDurationSeconds;
      row.workSessionNetDurationSeconds += m.netWorkDurationSeconds;
      workSessionGrossDurationSeconds += m.grossDurationSeconds;
      workSessionNetDurationSeconds += m.netWorkDurationSeconds;
    }

    let recordedWorkLogDurationSeconds = 0;
    for (const log of workLogs) {
      const row = ensureEmpRow(log.employee);
      row.workLogCount += 1;
      row.recordedWorkLogDurationSeconds += log.durationSeconds || 0;
      recordedWorkLogDurationSeconds += log.durationSeconds || 0;
    }

    let totalBreakDurationSeconds = 0;
    for (const brk of breaks) {
      const secs =
        brk.status === 'active'
          ? calculateDurationSeconds(brk.startTime, now)
          : brk.durationSeconds || 0;
      const row = ensureEmpRow(brk.employee);
      row.breakCount += 1;
      row.breakDurationSeconds += secs;
      totalBreakDurationSeconds += secs;
    }

    let totalInactivityDurationSeconds = 0;
    for (const inact of inactivityPeriods) {
      const secs =
        inact.status === 'active'
          ? calculateDurationSeconds(inact.startTime, now)
          : inact.durationSeconds || 0;
      const row = ensureEmpRow(inact.employee);
      row.inactivityCount += 1;
      row.inactivityDurationSeconds += secs;
      totalInactivityDurationSeconds += secs;
    }

    let trackedTaskDurationSeconds = 0;
    for (const timer of taskTimers) {
      const liveSlice =
        timer.status === 'active' && timer.activeSegmentStart
          ? calculateDurationSeconds(timer.activeSegmentStart, now)
          : 0;
      const secs = (timer.accumulatedSeconds || 0) + liveSlice;
      const row = ensureEmpRow(timer.employee);
      row.taskTimerCount += 1;
      row.trackedTaskDurationSeconds += secs;
      trackedTaskDurationSeconds += secs;
    }

    const perEmployee = Array.from(perEmployeeMap.values()).filter(
      (r) =>
        r.workSessionCount > 0 ||
        r.workLogCount > 0 ||
        r.breakCount > 0 ||
        r.inactivityCount > 0 ||
        r.taskTimerCount > 0 ||
        Boolean(employeeId)
    );

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
        isSingleDate: resolved.isSingleDate,
      },
      durationNote:
        'Work-session duration, recorded work-log duration, and tracked task-timer duration are reported separately and not added together because they can represent overlapping work.',
      totals: {
        workSessions: {
          count: sessions.length,
          grossDurationSeconds: workSessionGrossDurationSeconds,
          netDurationSeconds: workSessionNetDurationSeconds,
        },
        workLogs: {
          count: workLogs.length,
          recordedDurationSeconds: recordedWorkLogDurationSeconds,
        },
        breaks: {
          count: breaks.length,
          totalDurationSeconds: totalBreakDurationSeconds,
        },
        inactivity: {
          count: inactivityPeriods.length,
          totalDurationSeconds: totalInactivityDurationSeconds,
        },
        taskTimers: {
          count: taskTimers.length,
          trackedDurationSeconds: trackedTaskDurationSeconds,
        },
        tasks: {
          total: tasks.length,
          pending: tasks.filter((t) => t.status === 'pending' || t.status === 'assigned').length,
          inProgress: tasks.filter((t) => t.status === 'in-progress').length,
          completed: tasks.filter((t) => t.status === 'completed').length,
        },
      },
      perEmployee,
    });
  } catch (err) {
    return next(err);
  }
}

function resolveIntervalReportQuery(query, validStatuses) {
  const resolved = resolveDateParams(query, { defaultToToday: true });
  if (resolved.error) {
    return { error: resolved.error };
  }

  const { employeeId, status } = query || {};
  const filter = {};
  if (resolved.dateFilter !== undefined) {
    filter.date = resolved.dateFilter;
  }

  if (employeeId !== undefined && String(employeeId).trim() !== '') {
    if (!mongoose.isValidObjectId(employeeId)) {
      return { error: 'Invalid employeeId parameter' };
    }
    filter.employee = employeeId;
  }

  if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
    if (!validStatuses.includes(status)) {
      return {
        error: `status must be ${validStatuses.filter((v) => v !== 'all').join(' or ')}`,
      };
    }
    filter.status = status;
  }

  return { resolved, filter };
}

function getEffectiveDurationSeconds(record, now) {
  if (record.status === 'active') {
    return calculateDurationSeconds(record.startTime, now);
  }
  return record.durationSeconds || 0;
}

/**
 * GET /api/reports/breaks
 * Admin-only: dedicated break duration report with date range and employee filtering.
 */
async function getBreakReport(req, res, next) {
  try {
    const queryResult = resolveIntervalReportQuery(req.query, VALID_BREAK_REPORT_STATUSES);
    if (queryResult.error) {
      return res.status(400).json({ message: queryResult.error });
    }

    const { resolved, filter } = queryResult;
    const now = new Date();
    const breaks = await BreakSession.find(filter)
      .populate('employee', 'name email department role isActive')
      .sort({ date: -1, startTime: -1 });

    const employeeMap = new Map();
    const typeMap = new Map();
    let activeBreaks = 0;
    let completedBreaks = 0;
    let totalDurationSeconds = 0;

    const records = breaks.map((item) => {
      const durationSeconds = getEffectiveDurationSeconds(item, now);
      const isOngoing = item.status === 'active';
      totalDurationSeconds += durationSeconds;
      if (isOngoing) activeBreaks += 1;
      else completedBreaks += 1;

      const empSafe = formatUserSafe(item.employee);
      const empId = empSafe?.id || String(item.employee);
      if (!employeeMap.has(empId)) {
        employeeMap.set(empId, {
          employee: empSafe,
          breakCount: 0,
          activeCount: 0,
          completedCount: 0,
          totalDurationSeconds: 0,
        });
      }
      const empEntry = employeeMap.get(empId);
      empEntry.breakCount += 1;
      if (isOngoing) empEntry.activeCount += 1;
      else empEntry.completedCount += 1;
      empEntry.totalDurationSeconds += durationSeconds;

      const typeName = item.breakTypeName || 'Break';
      if (!typeMap.has(typeName)) {
        typeMap.set(typeName, { breakTypeName: typeName, count: 0, totalDurationSeconds: 0 });
      }
      const typeEntry = typeMap.get(typeName);
      typeEntry.count += 1;
      typeEntry.totalDurationSeconds += durationSeconds;

      return {
        id: String(item._id),
        employee: empSafe,
        workSessionId: String(item.workSession),
        breakTypeId: item.breakType ? String(item.breakType) : null,
        breakTypeName: typeName,
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime || null,
        durationSeconds,
        status: item.status,
        isOngoing,
      };
    });

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
      },
      records,
      perEmployee: Array.from(employeeMap.values()).sort(
        (a, b) => b.totalDurationSeconds - a.totalDurationSeconds
      ),
      byBreakType: Array.from(typeMap.values()).sort(
        (a, b) => b.totalDurationSeconds - a.totalDurationSeconds
      ),
      summary: {
        totalRecords: records.length,
        activeBreaks,
        completedBreaks,
        totalDurationSeconds,
        uniqueEmployees: employeeMap.size,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/idle-time
 * Admin-only: dedicated inactivity / idle time report with date range and employee filtering.
 */
async function getIdleTimeReport(req, res, next) {
  try {
    const queryResult = resolveIntervalReportQuery(req.query, VALID_IDLE_REPORT_STATUSES);
    if (queryResult.error) {
      return res.status(400).json({ message: queryResult.error });
    }

    const { resolved, filter } = queryResult;
    const now = new Date();
    const periods = await InactivityPeriod.find(filter)
      .populate('employee', 'name email department role isActive')
      .sort({ date: -1, startTime: -1 });

    const employeeMap = new Map();
    let activeIdlePeriods = 0;
    let resolvedIdlePeriods = 0;
    let totalDurationSeconds = 0;

    const records = periods.map((item) => {
      const durationSeconds = getEffectiveDurationSeconds(item, now);
      const isOngoing = item.status === 'active';
      totalDurationSeconds += durationSeconds;
      if (isOngoing) activeIdlePeriods += 1;
      else resolvedIdlePeriods += 1;

      const empSafe = formatUserSafe(item.employee);
      const empId = empSafe?.id || String(item.employee);
      if (!employeeMap.has(empId)) {
        employeeMap.set(empId, {
          employee: empSafe,
          idleCount: 0,
          activeCount: 0,
          resolvedCount: 0,
          totalDurationSeconds: 0,
        });
      }
      const empEntry = employeeMap.get(empId);
      empEntry.idleCount += 1;
      if (isOngoing) empEntry.activeCount += 1;
      else empEntry.resolvedCount += 1;
      empEntry.totalDurationSeconds += durationSeconds;

      return {
        id: String(item._id),
        employee: empSafe,
        workSessionId: String(item.workSession),
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime || null,
        durationSeconds,
        status: item.status,
        reason: item.reason || 'inactivity',
        isOngoing,
      };
    });

    return res.status(200).json({
      range: {
        startDate: resolved.startDateStr,
        endDate: resolved.endDateStr,
      },
      records,
      perEmployee: Array.from(employeeMap.values()).sort(
        (a, b) => b.totalDurationSeconds - a.totalDurationSeconds
      ),
      summary: {
        totalRecords: records.length,
        activeIdlePeriods,
        resolvedIdlePeriods,
        totalDurationSeconds,
        uniqueEmployees: employeeMap.size,
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/reports/live-status
 * Admin-only: return current real-time status snapshot for all employees.
 */
async function getLiveStatusReport(_req, res, next) {
  try {
    const snapshot = await getAllEmployeesLiveStatus();
    return res.status(200).json(snapshot);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardSummary,
  getAttendanceReport,
  getWorkHoursReport,
  getLeaveReport,
  getTaskReport,
  getDailySummaryReport,
  getBreakReport,
  getIdleTimeReport,
  getLiveStatusReport,
};
