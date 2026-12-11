const mongoose = require('mongoose');

const breakTypeSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Break type name is required'],
      trim: true,
      minlength: [2, 'Break type name must be at least 2 characters'],
      maxlength: [60, 'Break type name cannot exceed 60 characters'],
    },
    normalizedName: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    category: {
      type: String,
      enum: {
        values: ['lunch', 'tea', 'custom'],
        message: 'Category must be lunch, tea, or custom',
      },
      default: 'custom',
      required: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [250, 'Description cannot exceed 250 characters'],
    },
    maxDurationMinutes: {
      type: Number,
      default: null,
      min: [1, 'Max duration must be at least 1 minute'],
      max: [480, 'Max duration cannot exceed 480 minutes'],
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
        delete ret.normalizedName;
        return ret;
      },
    },
  }
);

breakTypeSchema.index(
  { normalizedName: 1 },
  { name: 'unique_break_type_normalized_name', unique: true }
);

breakTypeSchema.pre('validate', function syncNormalizedName() {
  if (typeof this.name === 'string') {
    this.normalizedName = this.name.trim().toLowerCase();
  }
});

const BreakType = mongoose.model('BreakType', breakTypeSchema);

module.exports = BreakType;
