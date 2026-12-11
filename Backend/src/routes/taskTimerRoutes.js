const express = require('express');
const {
  startTaskTimer,
  pauseTaskTimer,
  resumeTaskTimer,
  stopTaskTimer,
  getMyTaskTimers,
  getAllTaskTimers,
} = require('../controllers/taskTimerController');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Employee-only task duration tracking routes (scoped strictly to req.user._id)
router.post('/start', employeeOnly, startTaskTimer);
router.post('/pause', employeeOnly, pauseTaskTimer);
router.post('/resume', employeeOnly, resumeTaskTimer);
router.post('/stop', employeeOnly, stopTaskTimer);
router.get('/me', employeeOnly, getMyTaskTimers);

// Admin-only task timer monitoring route
router.get('/', adminOnly, getAllTaskTimers);

module.exports = router;
