const mongoose = require('mongoose');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const holidaySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Holiday name is required'],
      trim: true,
      minlength: [2, 'Holiday name must be at least 2 characters'],
      maxlength: [120, 'Holiday name cannot exceed 120 characters'],
    },
    date: {
      type: String,
      required: [true, 'Holiday date is required'],
      match: [DATE_STRING_REGEX, 'Holiday date must be in YYYY-MM-DD format'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Holiday description cannot exceed 300 characters'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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

holidaySchema.index({ date: -1 }, { name: 'holiday_date_idx' });

// Prevent duplicate active holidays on the same calendar date while allowing inactive history.
holidaySchema.index(
  { date: 1 },
  {
    name: 'unique_active_holiday_date',
    unique: true,
    partialFilterExpression: { isActive: true },
  }
);

const Holiday = mongoose.model('Holiday', holidaySchema);

module.exports = Holiday;
