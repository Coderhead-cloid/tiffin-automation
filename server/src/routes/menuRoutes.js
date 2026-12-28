const express = require('express');
const DailyMenu = require('../models/DailyMenu');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect, requireAdmin);

function normalizeDateUTC(dateStr) {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const d = dateStr ? new Date(dateStr) : new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function cleanItems(arr) {
  if (Array.isArray(arr)) {
    return arr.map((item) => String(item).trim()).filter(Boolean);
  }
  return String(arr || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

// GET /api/menus?date=YYYY-MM-DD
router.get('/', async (req, res, next) => {
  try {
    const date = normalizeDateUTC(req.query.date);
    const menu = await DailyMenu.findOne({ date });
    return res.json({
      menu: menu || {
        date,
        lunchItems: [],
        lunchNonVegItems: [],
        dinnerItems: [],
        dinnerNonVegItems: [],
      },
    });
  } catch (error) {
    return next(error);
  }
});

// PUT /api/menus
router.put('/', async (req, res, next) => {
  try {
    const {
      date: dateInput,
      lunchItems = [],
      lunchNonVegItems = [],
      dinnerItems = [],
      dinnerNonVegItems = [],
    } = req.body;
    const date = normalizeDateUTC(dateInput);

    const menu = await DailyMenu.findOneAndUpdate(
      { date },
      {
        date,
        lunchItems: cleanItems(lunchItems),
        lunchNonVegItems: cleanItems(lunchNonVegItems),
        dinnerItems: cleanItems(dinnerItems),
        dinnerNonVegItems: cleanItems(dinnerNonVegItems),
      },
      { new: true, upsert: true, runValidators: true }
    );

    return res.json({ menu });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
