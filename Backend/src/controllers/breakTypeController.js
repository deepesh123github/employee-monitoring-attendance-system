const mongoose = require('mongoose');
const BreakType = require('../models/BreakType');

const VALID_CATEGORIES = ['lunch', 'tea', 'custom'];

function formatBreakType(breakType) {
  return {
    id: breakType._id,
    name: breakType.name,
    category: breakType.category,
    description: breakType.description,
    maxDurationMinutes: breakType.maxDurationMinutes,
    isActive: breakType.isActive,
    createdBy: breakType.createdBy,
    createdAt: breakType.createdAt,
    updatedAt: breakType.updatedAt,
  };
}

/**
 * GET /api/break-types
 * Admin-only list of all break types with optional status and category filters.
 */
async function getBreakTypes(req, res, next) {
  try {
    const { status, category } = req.query || {};
    const filter = {};

    if (status === 'active') {
      filter.isActive = true;
    } else if (status === 'inactive') {
      filter.isActive = false;
    } else if (status !== undefined && String(status).trim() !== '' && status !== 'all') {
      return res.status(400).json({ message: 'status must be active, inactive, or all' });
    }

    if (category !== undefined && String(category).trim() !== '' && category !== 'all') {
      if (!VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({ message: 'category must be lunch, tea, or custom' });
      }
      filter.category = category;
    }

    const breakTypes = await BreakType.find(filter).sort({ createdAt: -1 });
    return res.status(200).json({
      breakTypes: breakTypes.map(formatBreakType),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/break-types/active
 * List active break types selectable by authenticated employees (and admins).
 */
async function getActiveBreakTypes(_req, res, next) {
  try {
    const breakTypes = await BreakType.find({ isActive: true }).sort({ name: 1 });
    return res.status(200).json({
      breakTypes: breakTypes.map(formatBreakType),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/break-types
 * Admin-only creation of a configurable break type (e.g., Lunch, Tea, Custom).
 */
async function createBreakType(req, res, next) {
  try {
    const { name, category, description, maxDurationMinutes, isActive } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
      return res.status(400).json({ message: 'Break type name must be between 2 and 60 characters' });
    }

    const resolvedCategory = category === undefined ? 'custom' : category;
    if (!VALID_CATEGORIES.includes(resolvedCategory)) {
      return res.status(400).json({ message: 'Category must be lunch, tea, or custom' });
    }

    if (description !== undefined && typeof description !== 'string') {
      return res.status(400).json({ message: 'Description must be a text value' });
    }

    if (
      maxDurationMinutes !== undefined &&
      maxDurationMinutes !== null &&
      (typeof maxDurationMinutes !== 'number' ||
        !Number.isFinite(maxDurationMinutes) ||
        maxDurationMinutes < 1 ||
        maxDurationMinutes > 480)
    ) {
      return res.status(400).json({ message: 'maxDurationMinutes must be between 1 and 480, or null' });
    }

    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const normalizedName = name.trim().toLowerCase();
    const duplicate = await BreakType.findOne({ normalizedName });
    if (duplicate) {
      return res.status(409).json({ message: 'A break type with this name already exists' });
    }

    const breakType = await BreakType.create({
      name: name.trim(),
      category: resolvedCategory,
      description: typeof description === 'string' ? description.trim() : '',
      maxDurationMinutes: maxDurationMinutes === undefined ? null : maxDurationMinutes,
      isActive: isActive !== undefined ? isActive : true,
      createdBy: req.user._id,
    });

    return res.status(201).json({
      message: 'Break type created successfully',
      breakType: formatBreakType(breakType),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'A break type with this name already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PUT /api/break-types/:id
 * Admin-only edit of a break type's name and configuration.
 */
async function updateBreakType(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid break type ID' });
    }

    const breakType = await BreakType.findById(id);
    if (!breakType) {
      return res.status(404).json({ message: 'Break type not found' });
    }

    const { name, category, description, maxDurationMinutes, isActive } = req.body || {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
        return res.status(400).json({ message: 'Break type name must be between 2 and 60 characters' });
      }
      const normalizedName = name.trim().toLowerCase();
      if (normalizedName !== breakType.normalizedName) {
        const duplicate = await BreakType.findOne({
          normalizedName,
          _id: { $ne: breakType._id },
        });
        if (duplicate) {
          return res.status(409).json({ message: 'A break type with this name already exists' });
        }
      }
      breakType.name = name.trim();
    }

    if (category !== undefined) {
      if (!VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({ message: 'Category must be lunch, tea, or custom' });
      }
      breakType.category = category;
    }

    if (description !== undefined) {
      if (typeof description !== 'string') {
        return res.status(400).json({ message: 'Description must be a text value' });
      }
      breakType.description = description.trim();
    }

    if (maxDurationMinutes !== undefined) {
      if (
        maxDurationMinutes !== null &&
        (typeof maxDurationMinutes !== 'number' ||
          !Number.isFinite(maxDurationMinutes) ||
          maxDurationMinutes < 1 ||
          maxDurationMinutes > 480)
      ) {
        return res.status(400).json({ message: 'maxDurationMinutes must be between 1 and 480, or null' });
      }
      breakType.maxDurationMinutes = maxDurationMinutes;
    }

    if (isActive !== undefined) {
      if (typeof isActive !== 'boolean') {
        return res.status(400).json({ message: 'isActive must be a boolean value' });
      }
      breakType.isActive = isActive;
    }

    await breakType.save();

    return res.status(200).json({
      message: 'Break type updated successfully',
      breakType: formatBreakType(breakType),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: 'A break type with this name already exists' });
    }
    if (err.name === 'ValidationError') {
      return res.status(400).json({ message: err.message });
    }
    return next(err);
  }
}

/**
 * PATCH /api/break-types/:id/status
 * Admin-only activation or deactivation of a break type (preserves historical records).
 */
async function updateBreakTypeStatus(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid break type ID' });
    }

    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive must be a boolean value' });
    }

    const breakType = await BreakType.findById(id);
    if (!breakType) {
      return res.status(404).json({ message: 'Break type not found' });
    }

    breakType.isActive = isActive;
    await breakType.save();

    return res.status(200).json({
      message: `Break type ${isActive ? 'activated' : 'deactivated'} successfully`,
      breakType: formatBreakType(breakType),
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getBreakTypes,
  getActiveBreakTypes,
  createBreakType,
  updateBreakType,
  updateBreakTypeStatus,
};
