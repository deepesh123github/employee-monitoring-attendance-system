const express = require('express');
const {
  createWorkLog,
  getMyWorkLogs,
  getMyWorkLogById,
  updateMyWorkLog,
  getAllWorkLogs,
  getEmployeeDailyWorkSummary,
} = require('../controllers/workLogController');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Employee-only daily work log routes (scoped strictly to req.user._id)
router.post('/', employeeOnly, createWorkLog);
router.get('/me', employeeOnly, getMyWorkLogs);
router.get('/me/:id', employeeOnly, getMyWorkLogById);
router.put('/me/:id', employeeOnly, updateMyWorkLog);

// Admin-only work log & daily summary routes
router.get('/summary/:employeeId', adminOnly, getEmployeeDailyWorkSummary);
router.get('/', adminOnly, getAllWorkLogs);

module.exports = router;
