const Task = require('../models/Task');

/**
 * Safely migrate legacy 'assigned' task status values to 'pending'
 * without deleting or modifying any historical task details or references.
 */
async function migrateAssignedTaskStatuses() {
  const result = await Task.updateMany(
    { status: 'assigned' },
    { $set: { status: 'pending' } }
  );

  return {
    matchedCount: result.matchedCount ?? result.n ?? 0,
    modifiedCount: result.modifiedCount ?? result.nModified ?? 0,
  };
}

module.exports = {
  migrateAssignedTaskStatuses,
};
