const User = require('../models/User');
const { COOKIE_NAME, verifyToken } = require('../utils/token');

/**
 * Verify JWT from the HttpOnly cookie, load the user from MongoDB,
 * check active status, and attach the verified database user to req.user.
 */
async function protect(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (err) {
      if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Invalid or expired authentication token' });
      }
      throw err;
    }

    if (!decoded || !decoded.id) {
      return res.status(401).json({ message: 'Invalid authentication token' });
    }

    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: 'Account is inactive. Please contact an administrator.' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Restrict route access based on the verified database user's role.
 */
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Access denied: insufficient permissions' });
    }

    return next();
  };
}

const adminOnly = authorize('admin');
const employeeOnly = authorize('employee');

module.exports = {
  protect,
  authorize,
  adminOnly,
  employeeOnly,
};

