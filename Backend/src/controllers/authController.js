const User = require('../models/User');
const {
  COOKIE_NAME,
  generateToken,
  verifyToken,
  setAuthCookie,
  clearAuthCookie,
} = require('../utils/token');
const {
  ensureEmployeeWorkSessionStarted,
  closeEmployeeOpenWorkSession,
} = require('../services/workSessionLifecycle');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    isActive: user.isActive,
  };
}

/**
 * POST /api/auth/login
 * Validate credentials against MongoDB, verify active status, and issue an HttpOnly JWT cookie.
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Please provide a valid email address' });
    }

    if (!password) {
      return res.status(400).json({ message: 'Password is required' });
    }

    const user = await User.findOne({ email: normalizedEmail }).select('+password');
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: 'Account is inactive. Please contact an administrator.' });
    }

    let workSessionPayload = null;
    let sessionAutoStarted = false;
    let recoveredSessions = [];

    if (user.role === 'employee') {
      const sessionResult = await ensureEmployeeWorkSessionStarted(user._id, new Date());
      workSessionPayload = sessionResult.formattedSession;
      sessionAutoStarted = sessionResult.created;
      recoveredSessions = sessionResult.recoveredSessions || [];
    }

    const token = generateToken(user);
    setAuthCookie(res, token);

    return res.status(200).json({
      message: 'Login successful',
      user: sanitizeUser(user),
      workSession: workSessionPayload,
      sessionAutoStarted,
      recoveredSessions,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/auth/me
 * Return the authenticated user's safe profile without password.
 */
function getMe(req, res) {
  return res.status(200).json({
    user: sanitizeUser(req.user),
  });
}

/**
 * POST /api/auth/logout
 * For an authenticated active employee, safely close any open WorkSession (plus open BreakSession
 * and TaskTimeSession) before clearing the HttpOnly authentication cookie.
 */
async function logout(req, res, next) {
  let sessionClosed = false;
  let breakClosed = false;
  let taskTimerStopped = false;

  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (token) {
      let decoded = null;
      try {
        decoded = verifyToken(token);
      } catch {
        decoded = null;
      }

      if (decoded?.id) {
        const user = await User.findById(decoded.id).select('_id role isActive');
        if (user && user.isActive && user.role === 'employee') {
          const closed = await closeEmployeeOpenWorkSession(user._id, new Date());
          if (closed) {
            sessionClosed = true;
            breakClosed = closed.breakClosed;
            taskTimerStopped = closed.taskTimerStopped;
          }
        }
      }
    }

    clearAuthCookie(res);
    return res.status(200).json({
      message: 'Logged out successfully',
      sessionClosed,
      breakClosed,
      taskTimerStopped,
    });
  } catch (err) {
    clearAuthCookie(res);
    return next(err);
  }
}

module.exports = {
  login,
  getMe,
  logout,
};

