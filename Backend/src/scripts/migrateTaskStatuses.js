const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const { connectDB } = require('../config/db');
const { migrateAssignedTaskStatuses } = require('../services/taskStatusMigration');
const Task = require('../models/Task');

async function runMigration() {
  try {
    await connectDB();
    const summary = await migrateAssignedTaskStatuses();
    console.log(
      `Task status migration complete. Matched: ${summary.matchedCount}, Modified: ${summary.modifiedCount}`
    );
  } finally {
    await Task.db.close().catch(() => {});
  }
}

runMigration().catch((error) => {
  console.error('Task status migration failed:', error.message);
  process.exit(1);
});
