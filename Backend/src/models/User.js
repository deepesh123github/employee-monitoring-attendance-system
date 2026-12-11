const mongoose = require('mongoose');
const { hashPassword, comparePassword } = require('../utils/password');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false,
    },
    role: {
      type: String,
      required: [true, 'Role is required'],
      enum: {
        values: ['admin', 'employee'],
        message: 'Role must be either admin or employee',
      },
      default: 'employee',
    },
    department: {
      type: String,
      trim: true,
      default: '',
      maxlength: [100, 'Department cannot exceed 100 characters'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.pre('save', async function hashUserPassword() {
  if (!this.isModified('password')) {
    return;
  }

  this.password = await hashPassword(this.password);
});

/**
 * Compare a candidate plain-text password with the stored bcrypt hash.
 */
userSchema.methods.comparePassword = async function compareUserPassword(candidatePassword) {
  return comparePassword(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);

module.exports = User;

