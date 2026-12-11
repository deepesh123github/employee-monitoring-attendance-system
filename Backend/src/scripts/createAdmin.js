const path = require('path');
const readline = require('readline');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const { connectDB } = require('../config/db');
const User = require('../models/User');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$.{53}$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function createNonTtyLineReader() {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  const pendingLines = [];
  const waitingResolvers = [];
  let isClosed = false;

  rl.on('line', (line) => {
    if (waitingResolvers.length > 0) {
      const resolve = waitingResolvers.shift();
      resolve(line);
    } else {
      pendingLines.push(line);
    }
  });

  rl.on('close', () => {
    isClosed = true;
    while (waitingResolvers.length > 0) {
      const resolve = waitingResolvers.shift();
      resolve('');
    }
  });

  return {
    nextLine() {
      if (pendingLines.length > 0) {
        return Promise.resolve(pendingLines.shift());
      }
      if (isClosed) {
        return Promise.resolve('');
      }
      return new Promise((resolve) => {
        waitingResolvers.push(resolve);
      });
    },
    close() {
      rl.close();
    },
  };
}

function promptTextTty(label) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(label, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function promptMaskedTty(label) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(label);

    let value = '';
    const wasRaw = Boolean(stdin.isRaw);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    function cleanup() {
      stdin.removeListener('data', onData);
      if (stdin.isTTY) {
        stdin.setRawMode(wasRaw);
      }
      stdin.pause();
    }

    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          stdout.write('\n');
          reject(new Error('Operation cancelled by user'));
          return;
        }
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          cleanup();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\b' || ch === '\x7f') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            stdout.write('\b \b');
          }
          continue;
        }
        if (ch >= ' ') {
          value += ch;
          stdout.write('*');
        }
      }
    }

    stdin.on('data', onData);
  });
}

function createPrompter() {
  if (process.stdin.isTTY) {
    return {
      ask: (label) => promptTextTty(label),
      askMasked: (label) => promptMaskedTty(label),
      close: () => {},
    };
  }

  const reader = createNonTtyLineReader();
  return {
    async ask(label) {
      process.stdout.write(label);
      const val = await reader.nextLine();
      process.stdout.write('\n');
      return val;
    },
    async askMasked(label) {
      process.stdout.write(label);
      const val = await reader.nextLine();
      process.stdout.write('\n');
      return val;
    },
    close() {
      reader.close();
    },
  };
}

function validateInputs({ name, email, department, password, confirmPassword }) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (trimmedName.length < 2 || trimmedName.length > 100) {
    return { error: 'Name must be between 2 and 100 characters.' };
  }

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    return { error: 'Please provide a valid email address.' };
  }

  const trimmedDepartment = typeof department === 'string' ? department.trim() : '';
  if (trimmedDepartment.length > 100) {
    return { error: 'Department cannot exceed 100 characters.' };
  }

  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }

  if (password.length > MAX_PASSWORD_LENGTH) {
    return { error: `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters.` };
  }

  if (password !== confirmPassword) {
    return { error: 'Passwords do not match.' };
  }

  return {
    data: {
      name: trimmedName,
      email: normalizedEmail,
      department: trimmedDepartment,
      password,
    },
  };
}

async function createAdmin() {
  const prompter = createPrompter();

  try {
    console.log('=== Create New Admin Account ===');

    const name = await prompter.ask('Admin full name: ');
    const email = await prompter.ask('Admin email address: ');
    const department = await prompter.ask('Department (optional, press Enter to skip): ');
    const password = await prompter.askMasked('Password (min 8 characters): ');
    const confirmPassword = await prompter.askMasked('Confirm password: ');

    prompter.close();

    const validation = validateInputs({
      name,
      email,
      department,
      password,
      confirmPassword,
    });

    if (validation.error) {
      console.error(`Validation error: ${validation.error}`);
      process.exitCode = 1;
      return;
    }

    const { data } = validation;

    await connectDB();

    const existingUser = await User.findOne({ email: data.email });
    if (existingUser) {
      console.error(
        `Cannot create Admin: an account with email "${data.email}" already exists (role: ${existingUser.role}). No changes were made.`
      );
      process.exitCode = 1;
      return;
    }

    // Password is hashed automatically by User schema pre('save') hook using bcryptjs.
    const createdAdmin = await User.create({
      name: data.name,
      email: data.email,
      password: data.password,
      role: 'admin',
      department: data.department,
      isActive: true,
    });

    const verifiedAdmin = await User.findById(createdAdmin._id).select('+password');
    const exists = Boolean(verifiedAdmin);
    const isAdminRole = exists && verifiedAdmin.role === 'admin';
    const isAccountActive = exists && verifiedAdmin.isActive === true;
    const isPasswordHashed =
      exists &&
      typeof verifiedAdmin.password === 'string' &&
      BCRYPT_HASH_REGEX.test(verifiedAdmin.password);
    const passwordCompareOk = exists ? await verifiedAdmin.comparePassword(data.password) : false;

    if (!exists || !isAdminRole || !isAccountActive || !isPasswordHashed || !passwordCompareOk) {
      console.error('Admin verification failed after creation.');
      process.exitCode = 1;
      return;
    }

    console.log('Admin account created and verified successfully:');
    console.log({
      id: String(verifiedAdmin._id),
      name: verifiedAdmin.name,
      email: verifiedAdmin.email,
      role: verifiedAdmin.role,
      department: verifiedAdmin.department,
      isActive: verifiedAdmin.isActive,
      passwordHashed: isPasswordHashed,
      passwordCompareOk,
    });
  } catch (err) {
    if (err.code === 11000) {
      console.error('Cannot create Admin: an account with that email already exists.');
    } else if (err.name === 'ValidationError') {
      console.error(`Validation error: ${err.message}`);
    } else {
      console.error('Create Admin failed:', err.message);
    }
    process.exitCode = 1;
  } finally {
    prompter.close();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
}

if (require.main === module) {
  createAdmin();
}

module.exports = {
  validateInputs,
};
