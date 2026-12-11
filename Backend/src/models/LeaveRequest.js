const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const leaveRequestSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Employee reference is required'],
    },
    leaveDate: {
      type: String,
      required: [true, 'Leave date is required'],
      match: [DATE_STRING_REGEX, 'Leave date must be in YYYY-MM-DD format'],
    },
    leaveType: {
      type: String,
      enum: {
        values: ['full-day', 'half-day'],
        message: 'Leave type must be full-day or half-day',
      },
      required: [true, 'Leave type is required'],
    },
    reason: {
      type: String,
      required: [true, 'Leave reason is required'],
      trim: true,
      minlength: [5, 'Reason must be at least 5 characters'],
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    status: {
      type: String,
      enum: {
        values: ['pending', 'approved', 'rejected'],
        message: 'Status must be pending, approved, or rejected',
      },
      default: 'pending',
      required: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    adminRemark: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Admin remark cannot exceed 500 characters'],
    },
    markedByAdmin: {
      type: Boolean,
      default: false,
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

leaveRequestSchema.index(
  { employee: 1, leaveDate: -1 },
  { name: 'leave_employee_date_idx' }
);

leaveRequestSchema.index(
  { status: 1, leaveDate: -1 },
  { name: 'leave_status_date_idx' }
);

// Prevent duplicate pending or approved leave requests for the same employee and date.
leaveRequestSchema.index(
  { employee: 1, leaveDate: 1 },
  {
    name: 'unique_active_leave_per_employee_date',
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'approved'] } },
  }
);

const LeaveRequest = mongoose.model('LeaveRequest', leaveRequestSchema);

module.exports = LeaveRequest;
