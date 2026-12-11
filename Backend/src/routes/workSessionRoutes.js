const express = require('express');
const {
  startWorkSession,
  endWorkSession,
  recordActivityHeartbeat,
  pauseForInactivity,
  resumeFromInactivity,
  getMyWorkSessions,
  getMyAttendanceHistory,
  getAllWorkSessions,
  getAllInactivityPeriods,
} = require('../controllers/workSessionController');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Employee-only work session & inactivity routes (scoped strictly to req.user._id)
router.post('/start', employeeOnly, startWorkSession);
router.post('/end', employeeOnly, endWorkSession);
router.post('/activity', employeeOnly, recordActivityHeartbeat);
router.post('/inactivity/pause', employeeOnly, pauseForInactivity);
router.post('/inactivity/resume', employeeOnly, resumeFromInactivity);
router.get('/me', employeeOnly, getMyWorkSessions);
router.get('/attendance/me', employeeOnly, getMyAttendanceHistory);

// Admin-only attendance & inactivity viewing routes
router.get('/inactivity', adminOnly, getAllInactivityPeriods);
router.get('/', adminOnly, getAllWorkSessions);

module.exports = router;
