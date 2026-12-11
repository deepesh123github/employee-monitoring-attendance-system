const express = require('express');
const {
  getBreakTypes,
  getActiveBreakTypes,
  createBreakType,
  updateBreakType,
  updateBreakTypeStatus,
} = require('../controllers/breakTypeController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

// Any authenticated user (Employee or Admin) can view active break types for selection
router.get('/active', getActiveBreakTypes);

// Admin-only break type configuration routes (no permanent DELETE route)
router.get('/', adminOnly, getBreakTypes);
router.post('/', adminOnly, createBreakType);
router.put('/:id', adminOnly, updateBreakType);
router.patch('/:id/status', adminOnly, updateBreakTypeStatus);

module.exports = router;
