const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const workSessionSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Employee reference is required'],
    },
    date: {
      type: String,
      required: [true, 'Session date is required'],
      match: [DATE_STRING_REGEX, 'Date must be in YYYY-MM-DD format'],
      index: true,
    },
    startTime: {
      type: Date,
      required: [true, 'Session start time is required'],
    },
    endTime: {
      type: Date,
      default: null,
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
    lastActivityAt: {
      type: Date,
      default: null,
    },
    grossDurationSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Gross duration cannot be negative'],
    },
    inactivitySeconds: {
      type: Number,
      default: 0,
      min: [0, 'Inactivity duration cannot be negative'],
    },
    breakSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Break duration cannot be negative'],
    },
    durationSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Duration cannot be negative'],
    },
    isRecovered: {
      type: Boolean,
      default: false,
    },
    recoveryNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: 250,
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

workSessionSchema.index(
  { employee: 1, date: -1 },
  { name: 'employee_date_idx' }
);

// Guarantee at the database level that an employee can have at most one open (active or paused) session at a time.
workSessionSchema.index(
  { employee: 1 },
  {
    name: 'unique_open_session_per_employee',
    unique: true,
    partialFilterExpression: { status: { $in: ['active', 'paused'] } },
  }
);

const WorkSession = mongoose.model('WorkSession', workSessionSchema);

module.exports = WorkSession;
