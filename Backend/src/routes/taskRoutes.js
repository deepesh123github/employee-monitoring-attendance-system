const express = require('express');
const {
  createTask,
  getAllTasks,
  getTasksByEmployee,
  updateTask,
  adminUpdateTaskStatus,
  getMyTasks,
  getMyTaskById,
  updateMyTaskStatus,
  getTaskAttachment,
} = require('../controllers/taskController');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');
const { handleOptionalTaskAttachment } = require('../middleware/uploadMiddleware');

const router = express.Router();

router.use(protect);

// Employee-only task routes (scoped strictly to req.user._id)
router.get('/me', employeeOnly, getMyTasks);
router.get('/me/:id', employeeOnly, getMyTaskById);
router.patch('/me/:id/status', employeeOnly, updateMyTaskStatus);

// Attachment retrieval (Admin or assigned Employee only)
router.get('/:id/attachment', getTaskAttachment);

// Admin-only task assignment & management routes
router.post('/', adminOnly, handleOptionalTaskAttachment, createTask);
router.get('/', adminOnly, getAllTasks);
router.get('/employee/:employeeId', adminOnly, getTasksByEmployee);
router.put('/:id', adminOnly, handleOptionalTaskAttachment, updateTask);
router.patch('/:id/status', adminOnly, adminUpdateTaskStatus);

module.exports = router;
