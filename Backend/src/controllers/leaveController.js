const mongoose = require('mongoose');
const LeaveRequest = require('../models/LeaveRequest');
const User = require('../models/User');
const {
  createNotificationForUser,
  notifyActiveAdmins,
} = require('../services/notificationService');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_LEAVE_TYPES = ['full-day', 'half-day'];
const VALID_LEAVE_STATUSES = ['pending', 'approved', 'rejected'];

function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_STRING_REGEX.test(dateStr.trim())) {
    return false;
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function formatUserRef(userDoc) {
  if (!userDoc || typeof userDoc !== 'object' || !userDoc.email) {
    return userDoc ? String(userDoc) : null;
  }
  return {
    id: userDoc._id,
    name: userDoc.name,
    email: userDoc.email,
    department: userDoc.department,
    role: userDoc.role,
    isActive: userDoc.isActive,
  };
}

function formatLeaveRequest(doc) {
  return {
    id: doc._id,
    employee: formatUserRef(doc.employee),
    leaveDate: doc.leaveDate,
    leaveType: doc.leaveType,
    reason: doc.reason,
    status: doc.status,
    reviewedBy: formatUserRef(doc.reviewedBy),
    reviewedAt: doc.reviewedAt,
    adminRemark: doc.adminRemark,
    markedByAdmin: Boolean(doc.markedByAdmin),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function summarizeLeaves(leaveRequests) {
  return {
    total: leaveRequests.length,
    pending: leaveRequests.filter((item) => item.status === 'pending').length,
    approved: leaveRequests.filter((item) => item.status === 'approved').length,
    rejected: leaveRequests.filter((item) => item.status === 'rejected').length,
  };
}

/**
 * POST /api/leaves
 * Authenticated employee submits a full-day or half-day leave request.
 */
async function submitLeaveRequest(req, res, next) {
  try {
    const employeeId = req.user._id;
    const { leaveDate, leaveType, reason } = req.body || {};

    if (typeof leaveDate !== 'string' || !isValidCalendarDate(leaveDate)) {
      return res.status(400).json({ message: 'leaveDate must be a valid YYYY-MM-DD calendar date' });
    }

    const normalizedDate = leaveDate.trim();
    const today = getLocalDateString();
    if (normalizedDate < today) {
      return res.status(400).json({ message: 'Leave date cannot be in the past' });
    }

    if (!VALID_LEAVE_TYPES.includes(leaveType)) {
      return res.status(400).json({ message: 'leaveType must be full-day or half-day' });
    }

    if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
      return res.status(400).json({ message: 'reason must be between 5 and 500 characters' });
    }

    const existingConflict = await LeaveRequest.findOne({
      employee: employeeId,
      leaveDate: normalizedDate,
      status: { $in: ['pending', 'approved'] },
    });

    if (existingConflict) {
      return res.status(409).json({
        message: `A ${existingConflict.status} leave request already exists for ${normalizedDate}`,
      });
    }

    const leaveRequest = await LeaveRequest.create({
      employee: employeeId,
      leaveDate: normalizedDate,
      leaveType,
      reason: reason.trim(),
      status: 'pending',
    });

    await notifyActiveAdmins({
      type: 'leave_submitted',
      title: 'New leave request submitted',
      message: `${req.user.name || 'An employee'} submitted a ${leaveType} leave request for ${normalizedDate}.`,
      relatedEntityType: 'LeaveRequest',
      relatedEntityId: leaveRequest._id,
      dedupeKey: `leave_submitted:${leaveRequest._id}`,
    });

    return res.status(201).json({
      message: 'Leave request submitted successfully',
      leaveRequest: formatLeaveRequest(leaveRequest),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: 'A pending or approved leave request already exists for this date',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * GET /api/leaves/me
 * Authenticated employee views only their own leave history and status.
 */
async function getMyLeaveRequests(req, res, next) {
  try {
    const employeeId = req.user._id;
    const { status, leaveType, from, to } = req.query || {};
    const filter = { employee: employeeId };

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!VALID_LEAVE_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'status must be pending, approved, or rejected' });
      }
      filter.status = status;
    }

    if (leaveType !== undefined && String(leaveType).trim() !== '' && leaveType !== 'all') {
      if (!VALID_LEAVE_TYPES.includes(leaveType)) {
        return res.status(400).json({ message: 'leaveType must be full-day or half-day' });
      }
      filter.leaveType = leaveType;
    }

    if (from !== undefined && String(from).trim() !== '') {
      const trimmedFrom = String(from).trim();
      if (!isValidCalendarDate(trimmedFrom)) {
        return res.status(400).json({ message: 'from must be a valid YYYY-MM-DD date' });
      }
      filter.leaveDate = { ...(filter.leaveDate || {}), $gte: trimmedFrom };
    }

    if (to !== undefined && String(to).trim() !== '') {
      const trimmedTo = String(to).trim();
      if (!isValidCalendarDate(trimmedTo)) {
        return res.status(400).json({ message: 'to must be a valid YYYY-MM-DD date' });
      }
      filter.leaveDate = { ...(filter.leaveDate || {}), $lte: trimmedTo };
    }

    const leaveRequests = await LeaveRequest.find(filter)
      .populate('reviewedBy', 'name email department role isActive')
      .sort({ leaveDate: -1, createdAt: -1 });

    const formatted = leaveRequests.map(formatLeaveRequest);
    return res.status(200).json({
      leaveRequests: formatted,
      summary: summarizeLeaves(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/leaves/me/:id
 * Authenticated employee views one of their own leave requests by ID.
 */
async function getMyLeaveRequestById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid leave request ID' });
    }

    const leaveRequest = await LeaveRequest.findOne({
      _id: id,
      employee: req.user._id,
    }).populate('reviewedBy', 'name email department role isActive');

    if (!leaveRequest) {
      return res.status(404).json({ message: 'Leave request not found' });
    }

    return res.status(200).json({
      leaveRequest: formatLeaveRequest(leaveRequest),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/leaves
 * Admin views leave requests for all employees with optional filters.
 */
async function getAllLeaveRequests(req, res, next) {
  try {
    const { employeeId, date, status, leaveType } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.employee = employeeId;
    }

    if (date !== undefined && String(date).trim() !== '') {
      const trimmedDate = String(date).trim();
      if (!isValidCalendarDate(trimmedDate)) {
        return res.status(400).json({ message: 'date must be a valid YYYY-MM-DD date' });
      }
      filter.leaveDate = trimmedDate;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      if (!VALID_LEAVE_STATUSES.includes(status)) {
        return res.status(400).json({ message: 'status must be pending, approved, or rejected' });
      }
      filter.status = status;
    }

    if (leaveType !== undefined && String(leaveType).trim() !== '' && leaveType !== 'all') {
      if (!VALID_LEAVE_TYPES.includes(leaveType)) {
        return res.status(400).json({ message: 'leaveType must be full-day or half-day' });
      }
      filter.leaveType = leaveType;
    }

    const leaveRequests = await LeaveRequest.find(filter)
      .populate('employee', 'name email department role isActive')
      .populate('reviewedBy', 'name email department role isActive')
      .sort({ leaveDate: -1, createdAt: -1 });

    const formatted = leaveRequests.map(formatLeaveRequest);
    return res.status(200).json({
      leaveRequests: formatted,
      summary: summarizeLeaves(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/leaves/employee/:employeeId
 * Admin views a specific employee's leave history.
 */
async function getEmployeeLeaveHistory(req, res, next) {
  try {
    const { employeeId } = req.params;
    if (!mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({ message: 'Invalid employee ID' });
    }

    const employee = await User.findOne({ _id: employeeId, role: 'employee' }).select(
      'name email department role isActive'
    );
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }

    const leaveRequests = await LeaveRequest.find({ employee: employee._id })
      .populate('reviewedBy', 'name email department role isActive')
      .sort({ leaveDate: -1, createdAt: -1 });

    const formatted = leaveRequests.map(formatLeaveRequest);
    return res.status(200).json({
      employee: formatUserRef(employee),
      leaveRequests: formatted,
      summary: summarizeLeaves(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Shared Admin handler to approve or reject a pending leave request.
 */
async function reviewLeaveRequest(req, res, next, targetStatus) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid leave request ID' });
    }

    const { adminRemark } = req.body || {};
    if (adminRemark !== undefined && typeof adminRemark !== 'string') {
      return res.status(400).json({ message: 'adminRemark must be a text value' });
    }
    if (typeof adminRemark === 'string' && adminRemark.trim().length > 500) {
      return res.status(400).json({ message: 'adminRemark cannot exceed 500 characters' });
    }

    const leaveRequest = await LeaveRequest.findById(id);
    if (!leaveRequest) {
      return res.status(404).json({ message: 'Leave request not found' });
    }

    if (leaveRequest.status !== 'pending') {
      return res.status(409).json({
        message: `Leave request has already been ${leaveRequest.status} and cannot be modified`,
      });
    }

    leaveRequest.status = targetStatus;
    leaveRequest.reviewedBy = req.user._id;
    leaveRequest.reviewedAt = new Date();
    leaveRequest.adminRemark = typeof adminRemark === 'string' ? adminRemark.trim() : '';

    await leaveRequest.save();
    await leaveRequest.populate('employee', 'name email department role isActive');
    await leaveRequest.populate('reviewedBy', 'name email department role isActive');

    const recipientId = leaveRequest.employee?._id || leaveRequest.employee;
    await createNotificationForUser({
      recipientId,
      type: targetStatus === 'approved' ? 'leave_approved' : 'leave_rejected',
      title: targetStatus === 'approved' ? 'Leave request approved' : 'Leave request rejected',
      message: `Your ${leaveRequest.leaveType} leave request for ${leaveRequest.leaveDate} has been ${targetStatus}.`,
      relatedEntityType: 'LeaveRequest',
      relatedEntityId: leaveRequest._id,
      dedupeKey: `leave_${targetStatus}:${leaveRequest._id}`,
    });

    return res.status(200).json({
      message: `Leave request ${targetStatus} successfully`,
      leaveRequest: formatLeaveRequest(leaveRequest),
    });
  } catch (err) {
    return next(err);
  }
}

function approveLeaveRequest(req, res, next) {
  return reviewLeaveRequest(req, res, next, 'approved');
}

function rejectLeaveRequest(req, res, next) {
  return reviewLeaveRequest(req, res, next, 'rejected');
}

/**
 * POST /api/leaves/admin
 * Admin directly marks an approved full-day or half-day leave for an active employee.
 */
async function adminMarkLeave(req, res, next) {
  try {
    const { employeeId, leaveDate, leaveType, reason, adminRemark } = req.body || {};

    if (!employeeId || !mongoose.isValidObjectId(employeeId)) {
      return res.status(400).json({ message: 'Please provide a valid employeeId' });
    }

    const employee = await User.findOne({ _id: employeeId, role: 'employee' }).select(
      'name email department role isActive'
    );
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    if (!employee.isActive) {
      return res.status(400).json({ message: 'Cannot mark leave for an inactive employee' });
    }

    if (typeof leaveDate !== 'string' || !isValidCalendarDate(leaveDate)) {
      return res.status(400).json({ message: 'leaveDate must be a valid YYYY-MM-DD calendar date' });
    }
    const normalizedDate = leaveDate.trim();

    if (!VALID_LEAVE_TYPES.includes(leaveType)) {
      return res.status(400).json({ message: 'leaveType must be full-day or half-day' });
    }

    if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
      return res.status(400).json({ message: 'reason must be between 5 and 500 characters' });
    }

    if (adminRemark !== undefined && typeof adminRemark !== 'string') {
      return res.status(400).json({ message: 'adminRemark must be a text value' });
    }
    if (typeof adminRemark === 'string' && adminRemark.trim().length > 500) {
      return res.status(400).json({ message: 'adminRemark cannot exceed 500 characters' });
    }

    const existingConflict = await LeaveRequest.findOne({
      employee: employee._id,
      leaveDate: normalizedDate,
      status: { $in: ['pending', 'approved'] },
    });

    if (existingConflict) {
      return res.status(409).json({
        message: `An active (${existingConflict.status}) leave record already exists for ${normalizedDate}`,
      });
    }

    const leaveRequest = await LeaveRequest.create({
      employee: employee._id,
      leaveDate: normalizedDate,
      leaveType,
      reason: reason.trim(),
      status: 'approved',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
      adminRemark: typeof adminRemark === 'string' ? adminRemark.trim() : '',
      markedByAdmin: true,
    });

    await leaveRequest.populate('employee', 'name email department role isActive');
    await leaveRequest.populate('reviewedBy', 'name email department role isActive');

    await createNotificationForUser({
      recipientId: employee._id,
      type: 'leave_approved',
      title: 'Leave marked by Admin',
      message: `An administrator marked a ${leaveType} leave for you on ${normalizedDate}.`,
      relatedEntityType: 'LeaveRequest',
      relatedEntityId: leaveRequest._id,
      dedupeKey: `leave_marked:${leaveRequest._id}`,
    });

    return res.status(201).json({
      message: `Marked ${leaveType} leave successfully`,
      leaveRequest: formatLeaveRequest(leaveRequest),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        message: 'A pending or approved leave record already exists for this employee and date',
      });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

module.exports = {
  submitLeaveRequest,
  getMyLeaveRequests,
  getMyLeaveRequestById,
  getAllLeaveRequests,
  getEmployeeLeaveHistory,
  approveLeaveRequest,
  rejectLeaveRequest,
  adminMarkLeave,
};
