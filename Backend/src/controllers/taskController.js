const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const Task = require('../models/Task');
const User = require('../models/User');
const { TASKS_UPLOAD_DIR, removeUploadedFile } = require('../middleware/uploadMiddleware');
const { createNotificationForUser } = require('../services/notificationService');

const VALID_PRIORITIES = ['low', 'medium', 'high'];
const VALID_TASK_STATUSES = ['pending', 'in-progress', 'completed'];
const VALID_EMPLOYEE_STATUSES = ['in-progress', 'completed'];

function normalizeTaskStatusInput(status) {
  if (typeof status !== 'string') return status;
  const trimmed = status.trim();
  return trimmed === 'assigned' ? 'pending' : trimmed;
}

function formatTaskStatus(status) {
  return status === 'assigned' ? 'pending' : status;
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

function formatAttachment(attachment) {
  if (!attachment || !attachment.url) {
    return null;
  }
  return {
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
    size: attachment.size,
    url: attachment.url,
  };
}

function formatTask(task) {
  return {
    id: task._id,
    title: task.title,
    description: task.description,
    assignedEmployee: formatUserRef(task.assignedEmployee),
    assignedBy: formatUserRef(task.assignedBy),
    priority: task.priority,
    deadline: task.deadline,
    status: formatTaskStatus(task.status),
    completedAt: task.completedAt || null,
    attachment: formatAttachment(task.attachment),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

function summarizeTasks(tasks) {
  const pending = tasks.filter(
    (t) => t.status === 'pending' || t.status === 'assigned'
  ).length;
  return {
    total: tasks.length,
    pending,
    inProgress: tasks.filter((t) => t.status === 'in-progress').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
  };
}

function buildAttachmentMetadata(file, taskId) {
  if (!file) return null;
  return {
    filename: file.filename,
    originalName: path.basename(file.originalname || file.filename).slice(0, 255),
    mimeType: file.mimetype,
    size: file.size,
    url: `/api/tasks/${taskId}/attachment`,
  };
}

async function validateAssignedEmployee(employeeId) {
  if (!employeeId || !mongoose.isValidObjectId(employeeId)) {
    const err = new Error('Please provide a valid assignedEmployee ID');
    err.statusCode = 400;
    throw err;
  }

  const employee = await User.findById(employeeId).select('name email department role isActive');
  if (!employee) {
    const err = new Error('Assigned employee not found');
    err.statusCode = 404;
    throw err;
  }

  if (employee.role !== 'employee') {
    const err = new Error('Tasks can only be assigned to users with the employee role');
    err.statusCode = 400;
    throw err;
  }

  if (!employee.isActive) {
    const err = new Error('Cannot assign a task to an inactive employee');
    err.statusCode = 400;
    throw err;
  }

  return employee;
}

function parseDeadline(rawDeadline) {
  if (!rawDeadline) return null;
  const parsed = new Date(rawDeadline);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

/**
 * POST /api/tasks
 * Admin-only: create and assign a task (with optional image attachment) to an active employee.
 */
async function createTask(req, res, next) {
  try {
    const { title, description, assignedEmployee, priority, deadline, status } = req.body || {};

    if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 120) {
      removeUploadedFile(req.file?.filename);
      return res.status(400).json({ message: 'Title must be between 3 and 120 characters' });
    }

    if (
      typeof description !== 'string' ||
      description.trim().length < 5 ||
      description.trim().length > 2000
    ) {
      removeUploadedFile(req.file?.filename);
      return res.status(400).json({ message: 'Description must be between 5 and 2000 characters' });
    }

    const resolvedPriority = priority === undefined ? 'medium' : priority;
    if (!VALID_PRIORITIES.includes(resolvedPriority)) {
      removeUploadedFile(req.file?.filename);
      return res.status(400).json({ message: 'Priority must be low, medium, or high' });
    }

    const resolvedStatus = status === undefined ? 'pending' : normalizeTaskStatusInput(status);
    if (!VALID_TASK_STATUSES.includes(resolvedStatus)) {
      removeUploadedFile(req.file?.filename);
      return res.status(400).json({ message: 'Status must be pending, in-progress, or completed' });
    }

    const parsedDeadline = parseDeadline(deadline);
    if (!parsedDeadline) {
      removeUploadedFile(req.file?.filename);
      return res.status(400).json({ message: 'Please provide a valid deadline date' });
    }

    try {
      await validateAssignedEmployee(assignedEmployee);
    } catch (validationErr) {
      removeUploadedFile(req.file?.filename);
      return res.status(validationErr.statusCode || 400).json({ message: validationErr.message });
    }

    const taskId = new mongoose.Types.ObjectId();
    const attachment = buildAttachmentMetadata(req.file, taskId);

    const task = await Task.create({
      _id: taskId,
      title: title.trim(),
      description: description.trim(),
      assignedEmployee,
      assignedBy: req.user._id,
      priority: resolvedPriority,
      deadline: parsedDeadline,
      status: resolvedStatus,
      completedAt: resolvedStatus === 'completed' ? new Date() : null,
      attachment,
    });

    await task.populate('assignedEmployee', 'name email department role isActive');
    await task.populate('assignedBy', 'name email department role isActive');

    const recipientId = task.assignedEmployee?._id || task.assignedEmployee;
    await createNotificationForUser({
      recipientId,
      type: 'task_assigned',
      title: 'New task assigned',
      message: `You have been assigned task "${task.title}" (priority: ${task.priority}).`,
      relatedEntityType: 'Task',
      relatedEntityId: task._id,
      dedupeKey: `task_assigned:${task._id}:${recipientId}`,
    });

    return res.status(201).json({
      message: 'Task created and assigned successfully',
      task: formatTask(task),
    });
  } catch (err) {
    removeUploadedFile(req.file?.filename);
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * GET /api/tasks
 * Admin-only: view all tasks with optional employeeId, status, and priority filters.
 */
async function getAllTasks(req, res, next) {
  try {
    const { employeeId, status, priority } = req.query || {};
    const filter = {};

    if (employeeId !== undefined && String(employeeId).trim() !== '') {
      if (!mongoose.isValidObjectId(employeeId)) {
        return res.status(400).json({ message: 'Invalid employeeId parameter' });
      }
      filter.assignedEmployee = employeeId;
    }

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      const normalizedStatus = normalizeTaskStatusInput(status);
      if (!VALID_TASK_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({ message: 'status must be pending, in-progress, or completed' });
      }
      filter.status =
        normalizedStatus === 'pending' ? { $in: ['pending', 'assigned'] } : normalizedStatus;
    }

    if (priority !== undefined && String(priority).trim() !== '' && priority !== 'all') {
      if (!VALID_PRIORITIES.includes(priority)) {
        return res.status(400).json({ message: 'priority must be low, medium, or high' });
      }
      filter.priority = priority;
    }

    const tasks = await Task.find(filter)
      .populate('assignedEmployee', 'name email department role isActive')
      .populate('assignedBy', 'name email department role isActive')
      .sort({ deadline: 1, createdAt: -1 });

    const formatted = tasks.map(formatTask);
    return res.status(200).json({
      tasks: formatted,
      summary: summarizeTasks(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/tasks/employee/:employeeId
 * Admin-only: view tasks assigned to a specific employee.
 */
async function getTasksByEmployee(req, res, next) {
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

    const tasks = await Task.find({ assignedEmployee: employee._id })
      .populate('assignedEmployee', 'name email department role isActive')
      .populate('assignedBy', 'name email department role isActive')
      .sort({ deadline: 1, createdAt: -1 });

    const formatted = tasks.map(formatTask);
    return res.status(200).json({
      employee: formatUserRef(employee),
      tasks: formatted,
      summary: summarizeTasks(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/tasks/:id
 * Admin-only: update task details, priority, deadline, assignment, status, or attachment.
 */
async function updateTask(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      removeUploadedFile(req.file?.filename);
      return res.status(400).json({ message: 'Invalid task ID' });
    }

    const task = await Task.findById(id);
    if (!task) {
      removeUploadedFile(req.file?.filename);
      return res.status(404).json({ message: 'Task not found' });
    }

    const previousAssigneeId = String(task.assignedEmployee);
    let hasTaskUpdates = false;
    const { title, description, assignedEmployee, priority, deadline, status, removeAttachment } =
      req.body || {};

    if (title !== undefined) {
      if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 120) {
        removeUploadedFile(req.file?.filename);
        return res.status(400).json({ message: 'Title must be between 3 and 120 characters' });
      }
      if (title.trim() !== task.title) hasTaskUpdates = true;
      task.title = title.trim();
    }

    if (description !== undefined) {
      if (
        typeof description !== 'string' ||
        description.trim().length < 5 ||
        description.trim().length > 2000
      ) {
        removeUploadedFile(req.file?.filename);
        return res.status(400).json({ message: 'Description must be between 5 and 2000 characters' });
      }
      if (description.trim() !== task.description) hasTaskUpdates = true;
      task.description = description.trim();
    }

    if (priority !== undefined) {
      if (!VALID_PRIORITIES.includes(priority)) {
        removeUploadedFile(req.file?.filename);
        return res.status(400).json({ message: 'Priority must be low, medium, or high' });
      }
      if (priority !== task.priority) hasTaskUpdates = true;
      task.priority = priority;
    }

    if (status !== undefined) {
      const normalizedStatus = normalizeTaskStatusInput(status);
      if (!VALID_TASK_STATUSES.includes(normalizedStatus)) {
        removeUploadedFile(req.file?.filename);
        return res.status(400).json({ message: 'Status must be pending, in-progress, or completed' });
      }
      if (normalizedStatus !== formatTaskStatus(task.status)) hasTaskUpdates = true;
      task.status = normalizedStatus;
      task.completedAt = normalizedStatus === 'completed' ? task.completedAt || new Date() : null;
    }

    if (deadline !== undefined) {
      const parsedDeadline = parseDeadline(deadline);
      if (!parsedDeadline) {
        removeUploadedFile(req.file?.filename);
        return res.status(400).json({ message: 'Please provide a valid deadline date' });
      }
      if (!task.deadline || parsedDeadline.getTime() !== task.deadline.getTime()) {
        hasTaskUpdates = true;
      }
      task.deadline = parsedDeadline;
    }

    if (
      assignedEmployee !== undefined &&
      String(assignedEmployee) !== String(task.assignedEmployee)
    ) {
      try {
        await validateAssignedEmployee(assignedEmployee);
      } catch (validationErr) {
        removeUploadedFile(req.file?.filename);
        return res.status(validationErr.statusCode || 400).json({ message: validationErr.message });
      }
      task.assignedEmployee = assignedEmployee;
    }

    const previousFilename = task.attachment?.filename;
    if (req.file) {
      task.attachment = buildAttachmentMetadata(req.file, task._id);
      hasTaskUpdates = true;
    } else if (removeAttachment === true || removeAttachment === 'true') {
      if (task.attachment) hasTaskUpdates = true;
      task.attachment = null;
    }

    await task.save();

    if ((req.file || removeAttachment === true || removeAttachment === 'true') && previousFilename) {
      removeUploadedFile(previousFilename);
    }

    await task.populate('assignedEmployee', 'name email department role isActive');
    await task.populate('assignedBy', 'name email department role isActive');

    const currentAssigneeId = String(task.assignedEmployee?._id || task.assignedEmployee);
    if (currentAssigneeId !== previousAssigneeId) {
      await createNotificationForUser({
        recipientId: currentAssigneeId,
        type: 'task_assigned',
        title: 'New task assigned',
        message: `You have been assigned task "${task.title}" (priority: ${task.priority}).`,
        relatedEntityType: 'Task',
        relatedEntityId: task._id,
        dedupeKey: `task_assigned:${task._id}:${currentAssigneeId}:${task.updatedAt.getTime()}`,
      });
    } else if (hasTaskUpdates) {
      await createNotificationForUser({
        recipientId: currentAssigneeId,
        type: 'task_updated',
        title: 'Assigned task updated',
        message: `Your assigned task "${task.title}" was updated (status: ${task.status}, priority: ${task.priority}).`,
        relatedEntityType: 'Task',
        relatedEntityId: task._id,
        dedupeKey: `task_updated:${task._id}:${task.updatedAt.getTime()}`,
      });
    }

    return res.status(200).json({
      message: 'Task updated successfully',
      task: formatTask(task),
    });
  } catch (err) {
    removeUploadedFile(req.file?.filename);
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PATCH /api/tasks/:id/status
 * Admin-only: update any task's status.
 */
async function adminUpdateTaskStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid task ID' });
    }

    const { status } = req.body || {};
    const normalizedStatus = normalizeTaskStatusInput(status);
    if (!VALID_TASK_STATUSES.includes(normalizedStatus)) {
      return res.status(400).json({ message: 'Status must be pending, in-progress, or completed' });
    }

    const task = await Task.findById(id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const previousStatus = formatTaskStatus(task.status);
    task.status = normalizedStatus;
    task.completedAt = normalizedStatus === 'completed' ? task.completedAt || new Date() : null;
    await task.save();
    await task.populate('assignedEmployee', 'name email department role isActive');
    await task.populate('assignedBy', 'name email department role isActive');

    if (normalizedStatus !== previousStatus) {
      const assigneeId = task.assignedEmployee?._id || task.assignedEmployee;
      await createNotificationForUser({
        recipientId: assigneeId,
        type: 'task_updated',
        title: 'Assigned task updated',
        message: `Task "${task.title}" status changed to ${task.status}.`,
        relatedEntityType: 'Task',
        relatedEntityId: task._id,
        dedupeKey: `task_updated:${task._id}:${task.updatedAt.getTime()}`,
      });
    }

    return res.status(200).json({
      message: 'Task status updated successfully',
      task: formatTask(task),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/tasks/me
 * Employee-only: view tasks assigned strictly to the authenticated employee.
 */
async function getMyTasks(req, res, next) {
  try {
    const employeeId = req.user._id;
    const { status, priority } = req.query || {};
    const filter = { assignedEmployee: employeeId };

    if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      const normalizedStatus = normalizeTaskStatusInput(status);
      if (!VALID_TASK_STATUSES.includes(normalizedStatus)) {
        return res.status(400).json({ message: 'status must be pending, in-progress, or completed' });
      }
      filter.status =
        normalizedStatus === 'pending' ? { $in: ['pending', 'assigned'] } : normalizedStatus;
    }

    if (priority !== undefined && String(priority).trim() !== '' && priority !== 'all') {
      if (!VALID_PRIORITIES.includes(priority)) {
        return res.status(400).json({ message: 'priority must be low, medium, or high' });
      }
      filter.priority = priority;
    }

    const tasks = await Task.find(filter)
      .populate('assignedBy', 'name email department role isActive')
      .sort({ deadline: 1, createdAt: -1 });

    const formatted = tasks.map(formatTask);
    return res.status(200).json({
      tasks: formatted,
      summary: summarizeTasks(formatted),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/tasks/me/:id
 * Employee-only: view details of a single task assigned to the authenticated employee.
 */
async function getMyTaskById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid task ID' });
    }

    const task = await Task.findOne({
      _id: id,
      assignedEmployee: req.user._id,
    }).populate('assignedBy', 'name email department role isActive');

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    return res.status(200).json({
      task: formatTask(task),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/tasks/me/:id/status
 * Employee-only: update progress status of their own assigned task to in-progress or completed.
 */
async function updateMyTaskStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid task ID' });
    }

    const { status } = req.body || {};
    if (!VALID_EMPLOYEE_STATUSES.includes(status)) {
      return res.status(400).json({
        message: 'Employees can only update task status to in-progress or completed',
      });
    }

    const task = await Task.findOne({
      _id: id,
      assignedEmployee: req.user._id,
    });

    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    if (task.status === 'completed' && status !== 'completed') {
      return res.status(400).json({
        message: 'Completed tasks cannot be moved back by an employee',
      });
    }

    task.status = status;
    task.completedAt = status === 'completed' ? task.completedAt || new Date() : null;
    await task.save();
    await task.populate('assignedBy', 'name email department role isActive');

    return res.status(200).json({
      message: 'Task status updated successfully',
      task: formatTask(task),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/tasks/:id/attachment
 * Authenticated Admin or assigned Employee: stream the uploaded task image safely.
 */
async function getTaskAttachment(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid task ID' });
    }

    const task = await Task.findById(id);
    if (!task || !task.attachment || !task.attachment.filename) {
      return res.status(404).json({ message: 'Task attachment not found' });
    }

    const isAdmin = req.user.role === 'admin';
    const isAssignedEmployee = String(task.assignedEmployee) === String(req.user._id);
    if (!isAdmin && !isAssignedEmployee) {
      return res.status(403).json({ message: 'Access denied: insufficient permissions' });
    }

    const safeFilename = path.basename(task.attachment.filename);
    const filePath = path.join(TASKS_UPLOAD_DIR, safeFilename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Attachment file is missing on server' });
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(task.attachment.mimeType);
    return res.sendFile(filePath);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  createTask,
  getAllTasks,
  getTasksByEmployee,
  updateTask,
  adminUpdateTaskStatus,
  getMyTasks,
  getMyTaskById,
  updateMyTaskStatus,
  getTaskAttachment,
};
