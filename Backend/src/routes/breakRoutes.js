const express = require('express');
const {
  startBreak,
  endBreak,
  getMyBreaks,
  getAllBreaks,
} = require('../controllers/breakController');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Employee-only break routes (scoped strictly to req.user._id)
router.post('/start', employeeOnly, startBreak);
router.post('/end', employeeOnly, endBreak);
router.get('/me', employeeOnly, getMyBreaks);

// Admin-only break monitoring route
router.get('/', adminOnly, getAllBreaks);

module.exports = router;
