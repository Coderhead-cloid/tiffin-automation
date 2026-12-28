const crypto = require('crypto');
const express = require('express');
const Admin = require('../models/Admin');
const {
  TOKEN_COOKIE_NAME,
  generateToken,
  getCookieOptions,
  protect,
  requireAdmin,
} = require('../middleware/auth');

const router = express.Router();

function safeTokenEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// POST /api/auth/setup — disabled unless SETUP_TOKEN env var matches and no admin exists
router.post('/setup', async (req, res, next) => {
  try {
    const setupToken = (process.env.SETUP_TOKEN || '').trim();
    if (!setupToken) {
      return res.status(403).json({
        message: 'Initial web setup is disabled. Use CLI seeding or configure SETUP_TOKEN.',
      });
    }

    const providedSetupToken =
      req.headers['x-setup-token'] || req.body?.setupToken || '';
    if (!safeTokenEqual(providedSetupToken, setupToken)) {
      return res.status(403).json({ message: 'Invalid setup token.' });
    }

    const existingCount = await Admin.countDocuments();
    if (existingCount > 0) {
      return res.status(403).json({
        message: 'Admin account already exists. Please sign in.',
      });
    }

    const { username, email, password } = req.body;
    if (
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ message: 'Username, email, and password are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    }

    const passwordHash = await Admin.hashPassword(password);
    const admin = await Admin.create({
      username: username.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      role: 'admin',
    });

    const token = generateToken(admin);
    res.cookie(TOKEN_COOKIE_NAME, token, getCookieOptions());

    return res.status(201).json({
      message: 'Admin account created successfully.',
      admin,
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/auth/status — checks whether initial setup is needed & enabled
router.get('/status', async (_req, res, next) => {
  try {
    const count = await Admin.countDocuments();
    const setupEnabled = Boolean((process.env.SETUP_TOKEN || '').trim());
    return res.json({ needsSetup: count === 0 && setupEnabled });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const admin = await Admin.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
    if (!admin) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const isMatch = await admin.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const token = generateToken(admin);
    res.cookie(TOKEN_COOKIE_NAME, token, getCookieOptions());

    return res.json({
      message: 'Login successful.',
      admin: admin.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  res.clearCookie(TOKEN_COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    path: '/',
  });
  return res.json({ message: 'Logged out successfully.' });
});

// GET /api/auth/me
router.get('/me', protect, (req, res) => {
  return res.json({ admin: req.admin });
});

// PATCH /api/auth/password — increments tokenVersion to revoke all previously issued JWTs
router.patch('/password', protect, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      !currentPassword ||
      !newPassword
    ) {
      return res.status(400).json({ message: 'Current and new password are required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters.' });
    }

    const admin = await Admin.findById(req.admin._id).select('+passwordHash');
    const isMatch = await admin.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({ message: 'Current password is incorrect.' });
    }

    admin.passwordHash = await Admin.hashPassword(newPassword);
    admin.tokenVersion = (Number(admin.tokenVersion) || 0) + 1;
    await admin.save();

    // Refresh current session cookie with the new tokenVersion while all old tokens are revoked
    const freshToken = generateToken(admin);
    res.cookie(TOKEN_COOKIE_NAME, freshToken, getCookieOptions());

    return res.json({ message: 'Password updated and previous sessions revoked.' });
  } catch (error) {
    return next(error);
  }
});

// GET /api/auth/employees — Admin only: list employee accounts
router.get('/employees', protect, requireAdmin, async (_req, res, next) => {
  try {
    const employees = await Admin.find({ role: 'employee' }).sort({ createdAt: -1 });
    return res.json({ employees });
  } catch (error) {
    return next(error);
  }
});

// POST /api/auth/employees — Admin only: create a new employee login
router.post('/employees', protect, requireAdmin, async (req, res, next) => {
  try {
    const { username, email, password } = req.body;
    if (
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ message: 'Username, email, and password are required.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    }

    const passwordHash = await Admin.hashPassword(password);
    const employee = await Admin.create({
      username: username.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      role: 'employee',
    });

    return res.status(201).json({ message: 'Employee account created.', employee });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/auth/employees/:id — Admin only: remove an employee login
router.delete('/employees/:id', protect, requireAdmin, async (req, res, next) => {
  try {
    const employee = await Admin.findOneAndDelete({ _id: req.params.id, role: 'employee' });
    if (!employee) {
      return res.status(404).json({ message: 'Employee account not found.' });
    }
    return res.json({ message: 'Employee account deleted.' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
