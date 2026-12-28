const jwt = require('jsonwebtoken');
const Admin = require('../models/Admin');

const TOKEN_COOKIE_NAME = 'tiffin_admin_token';

function generateToken(admin) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  const id = typeof admin === 'object' && admin?._id ? admin._id : admin;
  const tv = typeof admin === 'object' ? Number(admin?.tokenVersion) || 0 : 0;

  return jwt.sign({ id, tv }, secret, {
    algorithm: 'HS256',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

function getCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  };
}

function extractToken(req) {
  if (req.cookies && req.cookies[TOKEN_COOKIE_NAME]) {
    return req.cookies[TOKEN_COOKIE_NAME];
  }
  return null;
}

async function protect(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ message: 'Not authorized. Please log in.' });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
    const admin = await Admin.findById(decoded.id);
    if (!admin) {
      return res.status(401).json({ message: 'Session is no longer valid. Please log in again.' });
    }

    if ((Number(decoded.tv) || 0) !== (Number(admin.tokenVersion) || 0)) {
      return res.status(401).json({ message: 'Session expired due to security update. Please log in again.' });
    }

    req.admin = admin;
    return next();
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token. Please log in again.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.admin || req.admin.role === 'employee') {
    return res.status(403).json({ message: 'Admin access required.' });
  }
  return next();
}

module.exports = {
  TOKEN_COOKIE_NAME,
  generateToken,
  getCookieOptions,
  protect,
  requireAdmin,
};
