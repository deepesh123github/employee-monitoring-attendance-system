const mongoose = require('mongoose');
const Holiday = require('../models/Holiday');

const DATE_STRING_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_STRING_REGEX.test(dateStr.trim())) {
    return false;
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

function formatHoliday(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    date: doc.date,
    description: doc.description || '',
    isActive: Boolean(doc.isActive),
    createdBy: doc.createdBy ? String(doc.createdBy) : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * GET /api/holidays
 * Admin-only: list all holidays with optional status and date range filters.
 */
async function getHolidays(req, res, next) {
  try {
    const { status, startDate, endDate } = req.query || {};
    const filter = {};

    if (status === 'active') {
      filter.isActive = true;
    } else if (status === 'inactive') {
      filter.isActive = false;
    } else if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      return res.status(400).json({ message: 'status must be active, inactive, or all' });
    }

    const range = {};
    if (startDate !== undefined && String(startDate).trim() !== '') {
      const trimmed = String(startDate).trim();
      if (!isValidCalendarDate(trimmed)) {
        return res.status(400).json({ message: 'startDate must be a valid YYYY-MM-DD calendar date' });
      }
      range.$gte = trimmed;
    }
    if (endDate !== undefined && String(endDate).trim() !== '') {
      const trimmed = String(endDate).trim();
      if (!isValidCalendarDate(trimmed)) {
        return res.status(400).json({ message: 'endDate must be a valid YYYY-MM-DD calendar date' });
      }
      range.$lte = trimmed;
    }
    if (range.$gte && range.$lte && range.$gte > range.$lte) {
      return res.status(400).json({ message: 'startDate cannot be after endDate' });
    }
    if (Object.keys(range).length) {
      filter.date = range;
    }

    const holidays = await Holiday.find(filter).sort({ date: -1, createdAt: -1 });
    return res.status(200).json({
      holidays: holidays.map(formatHoliday),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/holidays/active
 * Authenticated users: list active company holidays.
 */
async function getActiveHolidays(_req, res, next) {
  try {
    const holidays = await Holiday.find({ isActive: true }).sort({ date: 1 });
    return res.status(200).json({
      holidays: holidays.map(formatHoliday),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/holidays
 * Admin-only: create a company holiday.
 */
async function createHoliday(req, res, next) {
  try {
    const { name, date, description, isActive } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
      return res.status(400).json({ message: 'Holiday name must be between 2 and 120 characters' });
    }

    if (typeof date !== 'string' || !isValidCalendarDate(date)) {
      return res.status(400).json({ message: 'Holiday date must be a valid YYYY-MM-DD calendar date' });
    }
    const normalizedDate = date.trim();

    if (description !== undefined && typeof description !== 'string') {
      return res.status(400).json({ message: 'Description must be a text value' });
    }
    if (typeof description === 'string' && description.trim().length > 300) {
      return res.status(400).json({ message: 'Description cannot exceed 300 characters' });
    }

    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const resolvedActive = isActive !== undefined ? isActive : true;
    if (resolvedActive) {
      const existing = await Holiday.findOne({ date: normalizedDate, isActive: true });
      if (existing) {
        return res.status(409).json({
          message: `An active holiday ("${existing.name}") already exists on ${normalizedDate}`,
        });
      }
    }

    const holiday = await Holiday.create({
      name: name.trim(),
      date: normalizedDate,
      description: typeof description === 'string' ? description.trim() : '',
      isActive: resolvedActive,
      createdBy: req.user._id,
    });

    return res.status(201).json({
      message: 'Holiday created successfully',
      holiday: formatHoliday(holiday),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An active holiday already exists on this date' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PUT /api/holidays/:id
 * Admin-only: edit holiday name, date, description, or active status.
 */
async function updateHoliday(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid holiday ID' });
    }

    const holiday = await Holiday.findById(id);
    if (!holiday) {
      return res.status(404).json({ message: 'Holiday not found' });
    }

    const { name, date, description, isActive } = req.body || {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
        return res.status(400).json({ message: 'Holiday name must be between 2 and 120 characters' });
      }
      holiday.name = name.trim();
    }

    if (date !== undefined) {
      if (typeof date !== 'string' || !isValidCalendarDate(date)) {
        return res.status(400).json({ message: 'Holiday date must be a valid YYYY-MM-DD calendar date' });
      }
      holiday.date = date.trim();
    }

    if (description !== undefined) {
      if (typeof description !== 'string') {
        return res.status(400).json({ message: 'Description must be a text value' });
      }
      if (description.trim().length > 300) {
        return res.status(400).json({ message: 'Description cannot exceed 300 characters' });
      }
      holiday.description = description.trim();
    }

    if (isActive !== undefined) {
      if (typeof isActive !== 'boolean') {
        return res.status(400).json({ message: 'isActive must be a boolean value' });
      }
      holiday.isActive = isActive;
    }

    if (holiday.isActive) {
      const conflict = await Holiday.findOne({
        date: holiday.date,
        isActive: true,
        _id: { $ne: holiday._id },
      });
      if (conflict) {
        return res.status(409).json({
          message: `An active holiday ("${conflict.name}") already exists on ${holiday.date}`,
        });
      }
    }

    await holiday.save();
    return res.status(200).json({
      message: 'Holiday updated successfully',
      holiday: formatHoliday(holiday),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An active holiday already exists on this date' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PATCH /api/holidays/:id/status
 * Admin-only: activate or deactivate a holiday without deleting historical records.
 */
async function updateHolidayStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid holiday ID' });
    }

    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const holiday = await Holiday.findById(id);
    if (!holiday) {
      return res.status(404).json({ message: 'Holiday not found' });
    }

    if (isActive) {
      const conflict = await Holiday.findOne({
        date: holiday.date,
        isActive: true,
        _id: { $ne: holiday._id },
      });
      if (conflict) {
        return res.status(409).json({
          message: `An active holiday ("${conflict.name}") already exists on ${holiday.date}`,
        });
      }
    }

    holiday.isActive = isActive;
    await holiday.save();

    return res.status(200).json({
      message: `Holiday ${isActive ? 'activated' : 'deactivated'} successfully`,
      holiday: formatHoliday(holiday),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'An active holiday already exists on this date' });
    }
    return next(err);
  }
}

module.exports = {
  getHolidays,
  getActiveHolidays,
  createHoliday,
  updateHoliday,
  updateHolidayStatus,
};
