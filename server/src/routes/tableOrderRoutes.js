const express = require('express');
const mongoose = require('mongoose');
const MenuItem = require('../models/MenuItem');
const Counter = require('../models/Counter');
const TableOrder = require('../models/TableOrder');
const { ORDER_STATUSES, SPICE_LEVELS } = require('../models/TableOrder');

const router = express.Router();

// GET /api/table-orders/menu — public menu from the existing MenuItem collection
router.get('/menu', async (req, res, next) => {
  try {
    const filter = { isAvailable: true };

    if (req.query.category && req.query.category !== 'All') {
      filter.category = String(req.query.category).trim();
    }

    if (req.query.search && String(req.query.search).trim()) {
      const escaped = String(req.query.search)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.name = new RegExp(escaped, 'i');
    }

    const items = await MenuItem.find(filter)
      .sort({ category: 1, name: 1 })
      .lean();

    const categories = [...new Set(items.map((item) => item.category))];
    return res.json({ items, categories });
  } catch (error) {
    return next(error);
  }
});

// GET /api/table-orders/kitchen/active — all active + today's served orders for KDS
router.get('/kitchen/active', async (_req, res, next) => {
  try {
    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    const orders = await TableOrder.find({
      $or: [
        { status: { $in: ['RECEIVED', 'PREPARING', 'READY'] } },
        { status: 'SERVED', updatedAt: { $gte: startOfToday } },
      ],
    })
      .sort({ createdAt: 1 })
      .lean();

    return res.json({ orders });
  } catch (error) {
    return next(error);
  }
});

// POST /api/table-orders — public customer order creation with server-side prices & TB-XXX ID
router.post('/', async (req, res, next) => {
  try {
    const tableNumber = String(req.body?.tableNumber || '').trim();
    const rawItems = req.body?.items;
    const orderNote = String(req.body?.orderNote || '').trim().slice(0, 300);

    if (!tableNumber) {
      return res.status(400).json({ message: 'Table number is required.' });
    }
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return res.status(400).json({ message: 'Please add at least one item to place an order.' });
    }

    const validIds = rawItems
      .map((i) => i?.menuItemId)
      .filter((id) => id && mongoose.isValidObjectId(id));

    const dbItems = await MenuItem.find({
      _id: { $in: validIds },
      isAvailable: true,
    }).lean();
    const dbMap = new Map(dbItems.map((d) => [String(d._id), d]));

    const normalizedItems = [];
    let totalAmount = 0;

    for (const raw of rawItems) {
      const dbItem = dbMap.get(String(raw?.menuItemId || ''));
      if (!dbItem) {
        return res.status(400).json({ message: 'One or more menu items are unavailable.' });
      }
      const quantity = Number(raw?.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return res.status(400).json({ message: 'Item quantity must be a whole number between 1 and 50.' });
      }

      let portion = 'Regular';
      let price = Number(dbItem.priceFull);
      if (dbItem.hasHalfFull && raw?.portion === 'Half') {
        portion = 'Half';
        price = Number(dbItem.priceHalf);
      } else if (dbItem.hasHalfFull) {
        portion = 'Full';
      }

      const supportsSpice = !['Drinks & Dessert'].includes(dbItem.category);
      const spiceLevel = supportsSpice
        ? SPICE_LEVELS.includes(raw?.spiceLevel)
          ? raw.spiceLevel
          : 'Medium'
        : 'None';

      const customInstructions = String(raw?.customInstructions || '').trim().slice(0, 250);
      totalAmount += price * quantity;

      normalizedItems.push({
        menuItemId: dbItem._id,
        name: dbItem.name,
        portion,
        quantity,
        price,
        spiceLevel,
        customInstructions,
      });
    }

    const orderId = await Counter.nextOrderId();
    const order = await TableOrder.create({
      orderId,
      tableNumber,
      items: normalizedItems,
      orderNote,
      totalAmount,
      status: 'RECEIVED',
    });

    return res.status(201).json({ order });
  } catch (error) {
    return next(error);
  }
});

// GET /api/table-orders/:orderId — single order fetch for customer live tracker
router.get('/:orderId', async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId || '').trim().toUpperCase();
    const order = await TableOrder.findOne({ orderId }).lean();
    if (!order) {
      return res.status(404).json({ message: `Order ${orderId} not found.` });
    }
    return res.json({ order });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/table-orders/:orderId/status — update order status from KDS
router.patch('/:orderId/status', async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId || '').trim().toUpperCase();
    const nextStatus = String(req.body?.status || '').trim().toUpperCase();

    if (!ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({
        message: `Invalid status. Allowed: ${ORDER_STATUSES.join(', ')}`,
      });
    }

    const order = await TableOrder.findOneAndUpdate(
      { orderId },
      { $set: { status: nextStatus } },
      { new: true, runValidators: true }
    );

    if (!order) {
      return res.status(404).json({ message: `Order ${orderId} not found.` });
    }

    return res.json({ order });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
