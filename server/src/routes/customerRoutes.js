const express = require('express');
const Customer = require('../models/Customer');
const DailyLog = require('../models/DailyLog');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect, requireAdmin);

const ALLOWED_CUSTOMER_FIELDS = [
  'name',
  'whatsappNumber',
  'address',
  'planType',
  'mealPreference',
  'dietaryNotes',
  'pricePerTiffin',
  'startDate',
  'isActive',
];

function pickCustomerFields(body = {}) {
  const picked = {};
  for (const field of ALLOWED_CUSTOMER_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field) && body[field] !== undefined) {
      picked[field] = body[field];
    }
  }
  return picked;
}

// GET /api/customers?search=&planType=&mealPreference=&isActive=
router.get('/', async (req, res, next) => {
  try {
    const { search, planType, mealPreference, isActive } = req.query;
    const filter = {};

    if (search && search.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { whatsappNumber: regex }, { address: regex }];
    }
    if (planType && ['Lunch', 'Dinner', 'Both'].includes(planType)) {
      filter.planType = planType;
    }
    if (mealPreference && ['Veg', 'Non-Veg'].includes(mealPreference)) {
      filter.mealPreference = mealPreference;
    }
    if (isActive === 'true' || isActive === 'false') {
      filter.isActive = isActive === 'true';
    }

    const customers = await Customer.find(filter).sort({ isActive: -1, createdAt: -1 });
    return res.json({ customers });
  } catch (error) {
    return next(error);
  }
});

// POST /api/customers
router.post('/', async (req, res, next) => {
  try {
    const customer = await Customer.create(pickCustomerFields(req.body));
    return res.status(201).json({ customer });
  } catch (error) {
    return next(error);
  }
});

// GET /api/customers/:id (includes delivery stats and recent logs for View modal)
router.get('/:id', async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found.' });
    }

    const [recentLogs, allLogs] = await Promise.all([
      DailyLog.find({ customerId: customer._id }).sort({ date: -1, mealType: 1 }).limit(10),
      DailyLog.find({ customerId: customer._id }).select('status extraItems'),
    ]);

    const stats = allLogs.reduce(
      (acc, log) => {
        if (log.status === 'Delivered') acc.delivered += 1;
        else if (log.status === 'Skipped') acc.skipped += 1;
        else acc.pending += 1;

        if (Array.isArray(log.extraItems)) {
          acc.extraCharges += log.extraItems.reduce((s, item) => s + (Number(item.price) || 0), 0);
        }
        return acc;
      },
      { delivered: 0, skipped: 0, pending: 0, extraCharges: 0 }
    );

    return res.json({ customer, stats, recentLogs });
  } catch (error) {
    return next(error);
  }
});

// PUT /api/customers/:id
router.put('/:id', async (req, res, next) => {
  try {
    const updates = pickCustomerFields(req.body);
    const customer = await Customer.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found.' });
    }
    return res.json({ customer });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/customers/:id/status (soft-delete / deactivate / reactivate)
router.patch('/:id/status', async (req, res, next) => {
  try {
    const { isActive } = req.body;
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ message: 'isActive boolean is required.' });
    }

    const customer = await Customer.findByIdAndUpdate(
      req.params.id,
      { isActive },
      { new: true, runValidators: true }
    );
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found.' });
    }

    return res.json({
      message: isActive ? 'Customer reactivated.' : 'Customer deactivated.',
      customer,
    });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/customers/:id (soft-delete by default; pass ?hard=true to permanently remove)
router.delete('/:id', async (req, res, next) => {
  try {
    if (req.query.hard === 'true') {
      const deleted = await Customer.findByIdAndDelete(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: 'Customer not found.' });
      }
      return res.json({ message: 'Customer permanently deleted.' });
    }

    const customer = await Customer.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true }
    );
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found.' });
    }
    return res.json({ message: 'Customer deactivated (soft-deleted).', customer });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
