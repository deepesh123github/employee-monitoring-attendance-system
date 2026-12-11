const mongoose = require('mongoose');
const User = require('../models/User');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatEmployee(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * GET /api/employees
 * List employee accounts with optional search (name/email) and status filter (active/inactive).
 */
async function getEmployees(req, res, next) {
  try {
    const query = { role: 'employee' };

    const { search, status } = req.query || {};
    if (typeof search === 'string' && search.trim()) {
      const safePattern = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: safePattern }, { email: safePattern }];
    }

    if (status === 'active') {
      query.isActive = true;
    } else if (status === 'inactive') {
      query.isActive = false;
    }

    const employees = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      employees: employees.map(formatEmployee),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/employees
 * Create a new employee account (Admin only). Password is hashed by User model pre-save hook.
 */
async function createEmployee(req, res, next) {
  try {
    const { name, email, password, department, isActive } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ message: 'Name must be at least 2 characters' });
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ message: 'Please provide a valid email address' });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }

    if (department !== undefined && typeof department !== 'string') {
      return res.status(400).json({ message: 'Department must be a text value' });
    }

    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    const employee = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role: 'employee',
      department: typeof department === 'string' ? department.trim() : '',
      isActive: isActive !== undefined ? isActive : true,
    });

    return res.status(201).json({
      message: 'Employee account created successfully',
      employee: formatEmployee(employee),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PUT /api/employees/:id
 * Update employee details (name, email, department, isActive).
 */
async function updateEmployee(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await User.findOne({ _id: id, role: 'employee' }).select('-password');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const { name, email, department, isActive } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ message: 'Name must be at least 2 characters' });
    }

    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({ message: 'Please provide a valid email address' });
    }

    if (department !== undefined && typeof department !== 'string') {
      return res.status(400).json({ message: 'Department must be a text value' });
    }

    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail !== employee.email) {
      const duplicate = await User.findOne({
        email: normalizedEmail,
        _id: { $ne: employee._id },
      });
      if (duplicate) {
        return res.status(409).json({ message: 'An account with this email already exists' });
      }
    }

    employee.name = name.trim();
    employee.email = normalizedEmail;
    employee.department = typeof department === 'string' ? department.trim() : '';
    if (isActive !== undefined) {
      employee.isActive = isActive;
    }

    await employee.save();

    return res.status(200).json({
      message: 'Employee updated successfully',
      employee: formatEmployee(employee),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PATCH /api/employees/:id/status
 * Activate or deactivate an employee account.
 */
async function updateEmployeeStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const employee = await User.findOne({ _id: id, role: 'employee' }).select('-password');
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    employee.isActive = isActive;
    await employee.save();

    return res.status(200).json({
      message: `Employee account ${isActive ? 'activated' : 'deactivated'} successfully`,
      employee: formatEmployee(employee),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/employees/:id/reset-password
 * Admin-only: reset an employee's password using the existing bcryptjs hashing mechanism.
 */
async function resetEmployeePassword(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const { password } = req.body || {};
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'New password is required' });
    }

    if (password.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters' });
    }

    if (password.length > 128) {
      return res.status(400).json({ message: 'New password cannot exceed 128 characters' });
    }

    const employee = await User.findOne({ _id: id, role: 'employee' });
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    // Setting password triggers User schema pre('save') -> hashPassword() in utils/password.js
    employee.password = password;
    await employee.save();

    return res.status(200).json({
      message: 'Employee password reset successfully',
      employee: formatEmployee(employee),
    });
  } catch (err) {
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

module.exports = {
  getEmployees,
  createEmployee,
  updateEmployee,
  updateEmployeeStatus,
  resetEmployeePassword,
};
