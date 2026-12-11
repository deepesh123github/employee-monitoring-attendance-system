const express = require('express');
const {
  getHolidays,
  getActiveHolidays,
  createHoliday,
  updateHoliday,
  updateHolidayStatus,
} = require('../controllers/holidayController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Authenticated users can read active company holidays
router.get('/active', getActiveHolidays);

// Admin-only holiday configuration routes (non-destructive deactivation preserves history)
router.get('/', adminOnly, getHolidays);
router.post('/', adminOnly, createHoliday);
router.put('/:id', adminOnly, updateHoliday);
router.patch('/:id/status', adminOnly, updateHolidayStatus);

module.exports = router;
