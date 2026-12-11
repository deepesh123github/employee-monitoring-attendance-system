const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const breakSessionSchema = new mongoose.Schema(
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
    breakType: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BreakType',
      required: [true, 'BreakType reference is required'],
    },
    breakTypeName: {
      type: String,
      required: [true, 'Break type name snapshot is required'],
      trim: true,
    },
    date: {
      type: String,
      required: [true, 'Break date is required'],
      match: [DATE_STRING_REGEX, 'Date must be in YYYY-MM-DD format'],
    },
    startTime: {
      type: Date,
      required: [true, 'Break start time is required'],
    },
    endTime: {
      type: Date,
      default: null,
    },
    durationSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Break duration cannot be negative'],
    },
    status: {
      type: String,
      enum: {
        values: ['active', 'completed'],
        message: 'Break status must be active or completed',
      },
      default: 'active',
      required: true,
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

breakSessionSchema.index(
  { employee: 1, date: -1 },
  { name: 'break_employee_date_idx' }
);

breakSessionSchema.index(
  { workSession: 1, startTime: -1 },
  { name: 'break_worksession_idx' }
);

// Guarantee at the database level that an employee can have at most one active break at a time.
breakSessionSchema.index(
  { employee: 1 },
  {
    name: 'unique_active_break_per_employee',
    unique: true,
    partialFilterExpression: { status: 'active' },
  }
);

const BreakSession = mongoose.model('BreakSession', breakSessionSchema);

module.exports = BreakSession;
