const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'token';
const DEFAULT_COOKIE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || !secret.trim()) {
    throw new Error('JWT_SECRET environment variable is required.');
  }
  return secret;
}

function getCookieBaseOptions() {
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'lax',
    path: '/',
  };
}

/**
 * Generate a signed JWT containing the verified database user's ID and role.
 */
function generateToken(user) {
  return jwt.sign(
    {
      id: String(user._id),
      role: user.role,
    },
    getJwtSecret(),
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '1d',
    }
  );
}

/**
 * Verify a JWT signature and expiration using JWT_SECRET.
 */
function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

/**
 * Store the signed JWT inside an HttpOnly cookie configured for the current environment.
 */
function setAuthCookie(res, token) {
  const parsedMaxAge = Number(process.env.JWT_COOKIE_MAX_AGE_MS);
  const maxAge =
    Number.isFinite(parsedMaxAge) && parsedMaxAge > 0
      ? parsedMaxAge
      : DEFAULT_COOKIE_MAX_AGE_MS;

  res.cookie(COOKIE_NAME, token, {
    ...getCookieBaseOptions(),
    maxAge,
  });
}

/**
 * Clear the authentication cookie using matching cookie settings.
 */
function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, getCookieBaseOptions());
}

module.exports = {
  COOKIE_NAME,
  generateToken,
  verifyToken,
  setAuthCookie,
  clearAuthCookie,
};

