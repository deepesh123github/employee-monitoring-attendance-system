const express = require('express');
const {
  getDashboardSummary,
  getAttendanceReport,
  getWorkHoursReport,
  getLeaveReport,
  getTaskReport,
  getDailySummaryReport,
  getBreakReport,
  getIdleTimeReport,
  getLiveStatusReport,
} = require('../controllers/reportController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, adminOnly);

router.get('/dashboard-summary', getDashboardSummary);
router.get('/attendance', getAttendanceReport);
router.get('/work-hours', getWorkHoursReport);
router.get('/leaves', getLeaveReport);
router.get('/tasks', getTaskReport);
router.get('/daily-summary', getDailySummaryReport);
router.get('/breaks', getBreakReport);
router.get('/idle-time', getIdleTimeReport);
router.get('/live-status', getLiveStatusReport);

module.exports = router;
