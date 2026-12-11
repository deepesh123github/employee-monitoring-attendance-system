const express = require('express');
const {
  submitLeaveRequest,
  getMyLeaveRequests,
  getMyLeaveRequestById,
  getAllLeaveRequests,
  getEmployeeLeaveHistory,
  approveLeaveRequest,
  rejectLeaveRequest,
  adminMarkLeave,
} = require('../controllers/leaveController');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Employee-only leave routes (scoped strictly to req.user._id)
router.post('/', employeeOnly, submitLeaveRequest);
router.get('/me', employeeOnly, getMyLeaveRequests);
router.get('/me/:id', employeeOnly, getMyLeaveRequestById);

// Admin-only leave management & history routes
router.get('/', adminOnly, getAllLeaveRequests);
router.post('/admin', adminOnly, adminMarkLeave);
router.get('/employee/:employeeId', adminOnly, getEmployeeLeaveHistory);
router.patch('/:id/approve', adminOnly, approveLeaveRequest);
router.patch('/:id/reject', adminOnly, rejectLeaveRequest);

module.exports = router;
