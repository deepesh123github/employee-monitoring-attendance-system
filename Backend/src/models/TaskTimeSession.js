const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const taskTimeSessionSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Employee reference is required'],
    },
    task: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      required: [true, 'Task reference is required'],
    },
    workSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WorkSession',
      required: [true, 'WorkSession reference is required'],
    },
    date: {
      type: String,
      required: [true, 'Date is required'],
      match: [DATE_STRING_REGEX, 'Date must be in YYYY-MM-DD format'],
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'paused', 'completed'],
        message: 'Status must be active, paused, or completed',
      },
      default: 'active',
      required: true,
    },
    pauseReason: {
      type: String,
      enum: {
        values: [null, 'manual', 'inactivity', 'break', 'work_session_ended'],
        message: 'Invalid pause reason',
      },
      default: null,
    },
    startedAt: {
      type: Date,
      required: [true, 'Start timestamp is required'],
    },
    endedAt: {
      type: Date,
      default: null,
    },
    activeSegmentStart: {
      type: Date,
      default: null,
    },
    accumulatedSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Accumulated duration cannot be negative'],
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

taskTimeSessionSchema.index(
  { employee: 1, date: -1, startedAt: -1 },
  { name: 'tasktimer_employee_date_idx' }
);

taskTimeSessionSchema.index(
  { task: 1, startedAt: -1 },
  { name: 'tasktimer_task_idx' }
);

// Prevent multiple open (active or paused) task timers simultaneously for the same employee.
taskTimeSessionSchema.index(
  { employee: 1 },
  {
    name: 'unique_open_task_timer_per_employee',
    unique: true,
    partialFilterExpression: { status: { $in: ['active', 'paused'] } },
  }
);

const TaskTimeSession = mongoose.model('TaskTimeSession', taskTimeSessionSchema);

module.exports = TaskTimeSession;
