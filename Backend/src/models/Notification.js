const mongoose = require('mongoose');

const VALID_NOTIFICATION_TYPES = [
  'task_assigned',
  'task_updated',
  'leave_approved',
  'leave_rejected',
  'leave_submitted',
  'work_log_submitted',
];

const VALID_ENTITY_TYPES = ['Task', 'LeaveRequest', 'WorkLog'];

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient user is required'],
    },
    type: {
      type: String,
      enum: {
        values: VALID_NOTIFICATION_TYPES,
        message: 'Invalid notification type',
      },
      required: [true, 'Notification type is required'],
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [160, 'Notification title cannot exceed 160 characters'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [500, 'Notification message cannot exceed 500 characters'],
    },
    relatedEntityType: {
      type: String,
      enum: {
        values: [...VALID_ENTITY_TYPES, null],
        message: 'Invalid related entity type',
      },
      default: null,
    },
    relatedEntityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    dedupeKey: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index(
  { recipient: 1, dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: 'string' } },
  }
);

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.VALID_NOTIFICATION_TYPES = VALID_NOTIFICATION_TYPES;
module.exports.VALID_ENTITY_TYPES = VALID_ENTITY_TYPES;
