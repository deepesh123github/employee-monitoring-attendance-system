const Notification = require('../models/Notification');
const User = require('../models/User');
const { emitUserNotificationEvent } = require('./realtimeMonitoring');

function formatNotification(doc) {
  return {
    id: String(doc._id),
    recipient: String(doc.recipient),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    relatedEntityType: doc.relatedEntityType || null,
    relatedEntityId: doc.relatedEntityId ? String(doc.relatedEntityId) : null,
    isRead: Boolean(doc.isRead),
    readAt: doc.readAt || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Persist a notification safely for one recipient with duplicate-key protection,
 * then push a real-time notification + updated unread count to only that user's Socket.IO room.
 */
async function createNotificationForUser({
  recipientId,
  type,
  title,
  message,
  relatedEntityType = null,
  relatedEntityId = null,
  dedupeKey,
}) {
  if (!recipientId) return null;

  try {
    const docData = {
      recipient: recipientId,
      type,
      title: String(title || '').trim().slice(0, 160),
      message: String(message || '').trim().slice(0, 500),
      relatedEntityType,
      relatedEntityId: relatedEntityId || null,
      isRead: false,
      readAt: null,
    };
    if (typeof dedupeKey === 'string' && dedupeKey.trim()) {
      docData.dedupeKey = dedupeKey.trim().slice(0, 200);
    }

    const notification = await Notification.create(docData);
    const formatted = formatNotification(notification);
    const unreadCount = await Notification.countDocuments({
      recipient: recipientId,
      isRead: false,
    });

    emitUserNotificationEvent(recipientId, 'notification:new', {
      notification: formatted,
      unreadCount,
    });

    return formatted;
  } catch (err) {
    // Skip duplicate notifications cleanly without interrupting caller business workflows.
    if (err.code === 11000) {
      return null;
    }
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

/**
 * Notify all active Admin accounts safely without duplicating per admin or event.
 */
async function notifyActiveAdmins({
  type,
  title,
  message,
  relatedEntityType = null,
  relatedEntityId = null,
  dedupeKey,
}) {
  try {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id');
    if (!admins.length) return [];

    const results = await Promise.all(
      admins.map((admin) =>
        createNotificationForUser({
          recipientId: admin._id,
          type,
          title,
          message,
          relatedEntityType,
          relatedEntityId,
          dedupeKey,
        })
      )
    );
    return results.filter(Boolean);
  } catch (err) {
    console.error('Failed to notify admins:', err.message);
    return [];
  }
}

module.exports = {
  formatNotification,
  createNotificationForUser,
  notifyActiveAdmins,
};
