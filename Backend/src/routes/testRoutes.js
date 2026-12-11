const express = require('express');
const { protect, adminOnly, employeeOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/admin', protect, adminOnly, (req, res) => {
  res.status(200).json({
    message: 'Admin access granted',
    user: {
      id: req.user._id,
      email: req.user.email,
      role: req.user.role,
    },
  });
});

router.get('/employee', protect, employeeOnly, (req, res) => {
  res.status(200).json({
    message: 'Employee access granted',
    user: {
      id: req.user._id,
      email: req.user.email,
      role: req.user.role,
    },
  });
});

module.exports = router;
