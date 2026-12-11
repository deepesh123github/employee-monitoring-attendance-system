const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_COMPLETION_STATUSES = ['pending', 'in-progress', 'completed'];

const workLogSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Employee reference is required'],
    },
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
    },
    taskName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [160, 'Task name cannot exceed 160 characters'],
    },
    taskTimerSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TaskTimeSession',
      default: null,
    },
    workDate: {
      type: String,
      required: [true, 'Work date is required'],
      match: [DATE_STRING_REGEX, 'Work date must be in YYYY-MM-DD format'],
    },
    startTime: {
      type: Date,
      default: null,
    },
    endTime: {
      type: Date,
      default: null,
    },
    completionStatus: {
      type: String,
      enum: {
        values: VALID_COMPLETION_STATUSES,
        message: 'Completion status must be pending, in-progress, or completed',
      },
      default: 'completed',
    },
    workDescription: {
      type: String,
      required: [true, 'Work description is required'],
      trim: true,
      minlength: [3, 'Work description must be at least 3 characters'],
      maxlength: [2000, 'Work description cannot exceed 2000 characters'],
    },
    durationSeconds: {
      type: Number,
      required: [true, 'Duration is required'],
      min: [0, 'Duration cannot be negative'],
      max: [86400, 'Duration for a single log cannot exceed 86400 seconds (24 hours)'],
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Remarks cannot exceed 1000 characters'],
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

workLogSchema.index(
  { employee: 1, workDate: -1, createdAt: -1 },
  { name: 'worklog_employee_date_idx' }
);

workLogSchema.index(
  { workDate: -1, createdAt: -1 },
  { name: 'worklog_date_idx' }
);

workLogSchema.index(
  { task: 1, workDate: -1 },
  { name: 'worklog_task_date_idx' }
);

const WorkLog = mongoose.model('WorkLog', workLogSchema);

module.exports = WorkLog;
