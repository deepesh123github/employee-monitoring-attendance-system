const express = require('express');
const {
  getEmployees,
  createEmployee,
  updateEmployee,
  updateEmployeeStatus,
  resetEmployeePassword,
} = require('../controllers/employeeController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect, adminOnly);

router.get('/', getEmployees);
router.post('/', createEmployee);
router.put('/:id', updateEmployee);
router.patch('/:id/status', updateEmployeeStatus);
router.patch('/:id/reset-password', resetEmployeePassword);

module.exports = router;
