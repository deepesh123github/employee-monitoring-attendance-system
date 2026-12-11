const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const { connectDB } = require('../config/db');
const User = require('../models/User');

const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$.{53}$/;

const SEED_USERS = [
  {
    name: 'System Admin',
    email: 'admin@company.com',
    password: 'AdminPassword123!',
    role: 'admin',
    department: 'Administration',
    isActive: true,
  },
  {
    name: 'Test Employee',
    email: 'employee@company.com',
    password: 'EmployeePassword123!',
    role: 'employee',
    department: 'Engineering',
    isActive: true,
  },
];

async function seedUsers() {
  try {
    await connectDB();

    for (const userData of SEED_USERS) {
      const normalizedEmail = userData.email.trim().toLowerCase();
      const existingUser = await User.findOne({ email: normalizedEmail });

      if (existingUser) {
        console.log(`Skipped existing user: ${normalizedEmail} (role: ${existingUser.role})`);
        continue;
      }

      await User.create(userData);
      console.log(`Created user: ${normalizedEmail} (role: ${userData.role})`);
    }

    console.log('Verifying seeded users...');
    for (const expected of SEED_USERS) {
      const normalizedEmail = expected.email.trim().toLowerCase();
      const storedUser = await User.findOne({ email: normalizedEmail }).select('+password');

      const exists = Boolean(storedUser);
      const roleMatches = exists && storedUser.role === expected.role;
      const passwordHashed =
        exists &&
        typeof storedUser.password === 'string' &&
        BCRYPT_HASH_REGEX.test(storedUser.password);

      console.log(
        `Verified ${normalizedEmail}: exists=${exists}, role=${storedUser?.role || 'none'}, roleMatches=${roleMatches}, passwordHashed=${passwordHashed}, isActive=${Boolean(storedUser?.isActive)}`
      );

      if (!exists || !roleMatches || !passwordHashed) {
        process.exitCode = 1;
      }
    }
  } catch (err) {
    console.error('Seed script failed:', err.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
}

seedUsers();

