const TaskTimeSession = require('../models/TaskTimeSession');
const WorkSession = require('../models/WorkSession');

function calculateElapsedSeconds(startTime, endTime) {
  const startMs = new Date(startTime).getTime();
  const endMs = new Date(endTime).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.floor((endMs - startMs) / 1000);
}

/**
 * Freeze an employee's currently active task timer (e.g., on inactivity pause or break start)
 * so task duration never accumulates while work is paused.
 */
async function pauseEmployeeActiveTaskTimer(employeeId, reason = 'manual', atTime = new Date()) {
  const activeTimer = await TaskTimeSession.findOne({
    employee: employeeId,
    status: 'active',
  });

  if (!activeTimer) {
    return null;
  }

  const sliceSeconds = activeTimer.activeSegmentStart
    ? calculateElapsedSeconds(activeTimer.activeSegmentStart, atTime)
    : 0;

  activeTimer.accumulatedSeconds = (activeTimer.accumulatedSeconds || 0) + sliceSeconds;
  activeTimer.activeSegmentStart = null;
  activeTimer.status = 'paused';
  activeTimer.pauseReason = reason;
  await activeTimer.save();

  return activeTimer;
}

/**
 * Stop any open (active or paused) task timer when an employee ends their WorkSession.
 */
async function stopEmployeeOpenTaskTimer(employeeId, atTime = new Date()) {
  const openTimer = await TaskTimeSession.findOne({
    employee: employeeId,
    status: { $in: ['active', 'paused'] },
  });

  if (!openTimer) {
    return null;
  }

  if (openTimer.status === 'active' && openTimer.activeSegmentStart) {
    openTimer.accumulatedSeconds =
      (openTimer.accumulatedSeconds || 0) +
      calculateElapsedSeconds(openTimer.activeSegmentStart, atTime);
  }

  openTimer.activeSegmentStart = null;
  openTimer.endedAt = atTime;
  openTimer.status = 'completed';
  openTimer.pauseReason = null;
  await openTimer.save();

  return openTimer;
}

/**
 * Resume a task timer that was paused specifically due to a break,
 * ONLY when the employee's WorkSession is active (not paused/completed).
 */
async function resumeBreakPausedTaskTimer(employeeId, atTime = new Date()) {
  const activeWorkSession = await WorkSession.findOne({
    employee: employeeId,
    status: 'active',
  });

  if (!activeWorkSession) {
    return null;
  }

  const breakPausedTimer = await TaskTimeSession.findOne({
    employee: employeeId,
    status: 'paused',
    pauseReason: 'break',
  });

  if (!breakPausedTimer) {
    return null;
  }

  breakPausedTimer.status = 'active';
  breakPausedTimer.pauseReason = null;
  breakPausedTimer.activeSegmentStart = atTime;
  await breakPausedTimer.save();

  return breakPausedTimer;
}

module.exports = {
  calculateElapsedSeconds,
  pauseEmployeeActiveTaskTimer,
  stopEmployeeOpenTaskTimer,
  resumeBreakPausedTaskTimer,
};
