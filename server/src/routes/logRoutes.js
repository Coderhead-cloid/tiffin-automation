const express = require('express');
const DailyLog = require('../models/DailyLog');
const Customer = require('../models/Customer');
const { syncCustomerInvoiceForDate } = require('../utils/invoiceSync');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect, requireAdmin);

const CUSTOMER_POPULATE =
  'name whatsappNumber address planType mealPreference dietaryNotes pricePerTiffin isActive';

function normalizeDateUTC(dateStr) {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const d = dateStr ? new Date(dateStr) : new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function ensureLogsForDate(date) {
  const activeCustomers = await Customer.find({ isActive: true }).select('_id planType');
  if (activeCustomers.length === 0) return;

  const ops = [];
  for (const customer of activeCustomers) {
    const mealTypes = customer.planType === 'Both' ? ['Lunch', 'Dinner'] : [customer.planType];
    for (const mealType of mealTypes) {
      ops.push({
        updateOne: {
          filter: { date, customerId: customer._id, mealType },
          update: {
            $setOnInsert: {
              date,
              customerId: customer._id,
              mealType,
              status: 'Pending',
              extraItems: [],
              notes: '',
            },
          },
          upsert: true,
        },
      });
    }
  }

  if (ops.length > 0) {
    await DailyLog.bulkWrite(ops, { ordered: false });
  }
}

// GET /api/logs?date=YYYY-MM-DD&mealType=Lunch|Dinner
router.get('/', async (req, res, next) => {
  try {
    const date = normalizeDateUTC(req.query.date);
    await ensureLogsForDate(date);

    const filter = { date };
    if (req.query.mealType && ['Lunch', 'Dinner'].includes(req.query.mealType)) {
      filter.mealType = req.query.mealType;
    }

    const logs = await DailyLog.find(filter)
      .populate('customerId', CUSTOMER_POPULATE)
      .sort({ mealType: 1, createdAt: 1 });

    // Only show logs for active customers in the daily dispatch sheet
    // (or logs already marked Delivered/Skipped so history isn't hidden)
    const filteredLogs = logs.filter(
      (log) => log.customerId && (log.customerId.isActive || log.status !== 'Pending')
    );

    const summary = filteredLogs.reduce(
      (acc, log) => {
        acc.total += 1;
        if (log.status === 'Delivered') acc.delivered += 1;
        else if (log.status === 'Skipped') acc.skipped += 1;
        else acc.pending += 1;
        acc.extrasTotal += (log.extraItems || []).reduce((s, i) => s + (Number(i.price) || 0), 0);
        return acc;
      },
      { total: 0, delivered: 0, skipped: 0, pending: 0, extrasTotal: 0 }
    );

    return res.json({ date: date.toISOString(), summary, logs: filteredLogs });
  } catch (error) {
    return next(error);
  }
});

// POST /api/logs/generate — explicitly syncs Pending logs for active customers on a date
router.post('/generate', async (req, res, next) => {
  try {
    const date = normalizeDateUTC(req.body.date);
    await ensureLogsForDate(date);

    const logs = await DailyLog.find({ date })
      .populate('customerId', CUSTOMER_POPULATE)
      .sort({ mealType: 1, createdAt: 1 });

    return res.json({ date: date.toISOString(), count: logs.length, logs });
  } catch (error) {
    return next(error);
  }
});

// POST /api/logs/bulk-deliver — marks all Pending logs for date (+ optional mealType) as Delivered
router.post('/bulk-deliver', async (req, res, next) => {
  try {
    const date = normalizeDateUTC(req.body.date);
    const { mealType } = req.body;

    await ensureLogsForDate(date);

    const activeIds = await Customer.find({ isActive: true }).distinct('_id');
    const filter = {
      date,
      status: 'Pending',
      customerId: { $in: activeIds },
    };
    if (mealType && ['Lunch', 'Dinner'].includes(mealType)) {
      filter.mealType = mealType;
    }

    const result = await DailyLog.updateMany(filter, { $set: { status: 'Delivered' } });

    // Sync monthly invoices for all active customers affected by bulk update
    await Promise.all(
      activeIds.map((customerId) =>
        syncCustomerInvoiceForDate(customerId, date).catch(() => {})
      )
    );

    return res.json({
      message: `${result.modifiedCount} pending delivery log(s) marked as Delivered.`,
      modifiedCount: result.modifiedCount,
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/logs/:id — update status, extraItems, or notes immediately
router.patch('/:id', async (req, res, next) => {
  try {
    const { status, extraItems, notes } = req.body;
    const update = {};
    if (typeof status === 'string' && ['Delivered', 'Skipped', 'Pending'].includes(status)) {
      update.status = status;
    }
    if (Array.isArray(extraItems)) {
      update.extraItems = extraItems
        .map((item) => ({
          itemName: String(item?.itemName || '').trim(),
          price: Number(item?.price),
        }))
        .filter((item) => item.itemName && Number.isFinite(item.price) && item.price >= 0);
    }
    if (typeof notes === 'string') {
      update.notes = notes.trim().slice(0, 300);
    }

    const log = await DailyLog.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true, runValidators: true }
    ).populate('customerId', CUSTOMER_POPULATE);

    if (!log) {
      return res.status(404).json({ message: 'Daily log not found.' });
    }

    // Immediately recalculate customer's monthly invoice when status changes (Delivered <-> Skipped <-> Pending)
    const updatedInvoice = await syncCustomerInvoiceForDate(
      log.customerId?._id || log.customerId,
      log.date
    ).catch(() => null);

    return res.json({ log, invoice: updatedInvoice });
  } catch (error) {
    return next(error);
  }
});

// POST /api/logs/:id/extras — add one extra item immediately
router.post('/:id/extras', async (req, res, next) => {
  try {
    const itemName = String(req.body.itemName || '').trim();
    const price = Number(req.body.price);

    if (!itemName) {
      return res.status(400).json({ message: 'Extra item name is required.' });
    }
    if (Number.isNaN(price) || price < 0) {
      return res.status(400).json({ message: 'Price must be a valid non-negative number.' });
    }

    const log = await DailyLog.findByIdAndUpdate(
      req.params.id,
      { $push: { extraItems: { itemName, price } } },
      { new: true, runValidators: true }
    ).populate('customerId', CUSTOMER_POPULATE);

    if (!log) {
      return res.status(404).json({ message: 'Daily log not found.' });
    }

    await syncCustomerInvoiceForDate(log.customerId?._id || log.customerId, log.date).catch(() => {});
    return res.json({ log });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/logs/:id/extras/:index — remove one extra item immediately
router.delete('/:id/extras/:index', async (req, res, next) => {
  try {
    const index = Number(req.params.index);
    const log = await DailyLog.findById(req.params.id);
    if (!log) {
      return res.status(404).json({ message: 'Daily log not found.' });
    }
    if (!Number.isInteger(index) || index < 0 || index >= log.extraItems.length) {
      return res.status(400).json({ message: 'Invalid extra item index.' });
    }

    log.extraItems.splice(index, 1);
    await log.save();
    await log.populate('customerId', CUSTOMER_POPULATE);
    await syncCustomerInvoiceForDate(log.customerId?._id || log.customerId, log.date).catch(() => {});

    return res.json({ log });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
