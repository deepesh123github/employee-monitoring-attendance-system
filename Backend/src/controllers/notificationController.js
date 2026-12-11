const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { formatNotification } = require('../services/notificationService');
const { emitUserNotificationEvent } = require('../services/realtimeMonitoring');

const VALID_STATUS_FILTERS = ['all', 'unread', 'read'];

/**
 * GET /api/notifications
 * Authenticated user (Admin or Employee) views only their own notifications.
 */
async function getMyNotifications(req, res, next) {
  try {
    const userId = req.user._id;
    const { status = 'all', limit } = req.query || {};

    if (!VALID_STATUS_FILTERS.includes(status)) {
      return res.status(400).json({ message: 'status must be all, unread, or read' });
    }

    let parsedLimit = 50;
    if (limit !== undefined && String(limit).trim() !== '') {
      const n = Number(limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        return res.status(400).json({ message: 'limit must be an integer between 1 and 100' });
      }
      parsedLimit = n;
    }

    const filter = { recipient: userId };
    if (status === 'unread') filter.isRead = false;
    if (status === 'read') filter.isRead = true;

    const [docs, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(parsedLimit),
      Notification.countDocuments({ recipient: userId, isRead: false }),
    ]);

    return res.status(200).json({
      notifications: docs.map(formatNotification),
      unreadCount,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/notifications/unread-count
 * Return unread notification count for the authenticated user.
 */
async function getUnreadNotificationCount(req, res, next) {
  try {
    const unreadCount = await Notification.countDocuments({
      recipient: req.user._id,
      isRead: false,
    });

    return res.status(200).json({ unreadCount });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/notifications/:id/read
 * Mark one notification belonging strictly to the authenticated user as read.
 */
async function markNotificationAsRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid notification ID' });
    }

    const userId = req.user._id;
    const notification = await Notification.findOne({
      _id: id,
      recipient: userId,
    });

    if (!notification) {
      return res.status(404).json({ message: 'Notification not found' });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      notification.readAt = new Date();
      await notification.save();
    }

    const unreadCount = await Notification.countDocuments({
      recipient: userId,
      isRead: false,
    });

    const formatted = formatNotification(notification);
    emitUserNotificationEvent(userId, 'notification:read_updated', {
      notificationId: formatted.id,
      unreadCount,
      allRead: false,
    });

    return res.status(200).json({
      message: 'Notification marked as read',
      notification: formatted,
      unreadCount,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/notifications/read-all
 * Mark all unread notifications belonging to the authenticated user as read.
 */
async function markAllNotificationsAsRead(req, res, next) {
  try {
    const userId = req.user._id;
    const now = new Date();

    const updateResult = await Notification.updateMany(
      { recipient: userId, isRead: false },
      { $set: { isRead: true, readAt: now } }
    );

    emitUserNotificationEvent(userId, 'notification:read_updated', {
      unreadCount: 0,
      allRead: true,
    });

    return res.status(200).json({
      message: 'All notifications marked as read',
      modifiedCount: updateResult.modifiedCount || 0,
      unreadCount: 0,
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getMyNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
