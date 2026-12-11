const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema(
  {
    filename: {
      type: String,
      required: true,
      trim: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: Number,
      required: true,
      min: 1,
    },
    url: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      minlength: [3, 'Task title must be at least 3 characters'],
      maxlength: [120, 'Task title cannot exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Task description is required'],
      trim: true,
      minlength: [5, 'Task description must be at least 5 characters'],
      maxlength: [2000, 'Task description cannot exceed 2000 characters'],
    },
    assignedEmployee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned employee is required'],
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigning admin is required'],
    },
    priority: {
      type: String,
      enum: {
        values: ['low', 'medium', 'high'],
        message: 'Priority must be low, medium, or high',
      },
      default: 'medium',
      required: true,
    },
    deadline: {
      type: Date,
      required: [true, 'Task deadline is required'],
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'in-progress', 'completed'],
        message: 'Status must be pending, in-progress, or completed',
      },
      default: 'pending',
      required: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    attachment: {
      type: attachmentSchema,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

taskSchema.index(
  { assignedEmployee: 1, status: 1, deadline: 1 },
  { name: 'task_employee_status_deadline_idx' }
);

taskSchema.index(
  { status: 1, deadline: 1 },
  { name: 'task_status_deadline_idx' }
);

taskSchema.index(
  { assignedEmployee: 1, createdAt: -1 },
  { name: 'task_employee_created_idx' }
);

const Task = mongoose.model('Task', taskSchema);

module.exports = Task;
