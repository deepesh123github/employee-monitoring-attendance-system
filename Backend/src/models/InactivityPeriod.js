const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const inactivityPeriodSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Employee reference is required'],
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
    startTime: {
      type: Date,
      required: [true, 'Inactivity start time is required'],
    },
    endTime: {
      type: Date,
      default: null,
    },
    durationSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Inactivity duration cannot be negative'],
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'resolved'],
        message: 'Inactivity status must be active or resolved',
      },
      default: 'active',
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      default: 'inactivity',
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

inactivityPeriodSchema.index(
  { employee: 1, date: -1 },
  { name: 'inactivity_employee_date_idx' }
);

inactivityPeriodSchema.index(
  { workSession: 1, startTime: -1 },
  { name: 'inactivity_worksession_idx' }
);

// Prevent multiple simultaneous active inactivity records for the same employee/session.
inactivityPeriodSchema.index(
  { employee: 1 },
  {
    name: 'unique_active_inactivity_per_employee',
    unique: true,
    partialFilterExpression: { status: 'active' },
  }
);

const InactivityPeriod = mongoose.model('InactivityPeriod', inactivityPeriodSchema);

module.exports = InactivityPeriod;
