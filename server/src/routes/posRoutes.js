const express = require('express');
const mongoose = require('mongoose');
const MenuItem = require('../models/MenuItem');
const PosOrder = require('../models/PosOrder');
const RestaurantSettings = require('../models/RestaurantSettings');
const { generateUpiQrDataUrl } = require('../utils/upiQr');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

const DEMO_MENU_ITEMS = [
  // Veg Main
  { name: 'Dal Makhani', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 140, priceFull: 240 },
  { name: 'Dal Tadka', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 110, priceFull: 190 },
  { name: 'Paneer Butter Masala', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 170, priceFull: 290 },
  { name: 'Shahi Paneer', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 170, priceFull: 280 },
  { name: 'Kadhai Paneer', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 180, priceFull: 300 },
  { name: 'Chole Masala', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 120, priceFull: 210 },
  { name: 'Mix Veg', category: 'Veg Main', isVeg: true, hasHalfFull: true, priceHalf: 130, priceFull: 220 },
  // Non-Veg Main
  { name: 'Butter Chicken', category: 'Non-Veg Main', isVeg: false, hasHalfFull: true, priceHalf: 220, priceFull: 390 },
  { name: 'Kadhai Chicken', category: 'Non-Veg Main', isVeg: false, hasHalfFull: true, priceHalf: 210, priceFull: 370 },
  { name: 'Chicken Curry', category: 'Non-Veg Main', isVeg: false, hasHalfFull: true, priceHalf: 190, priceFull: 340 },
  { name: 'Egg Curry', category: 'Non-Veg Main', isVeg: false, hasHalfFull: true, priceHalf: 130, priceFull: 220 },
  // Rice & Biryani
  { name: 'Steamed Rice', category: 'Rice & Biryani', isVeg: true, hasHalfFull: true, priceHalf: 70, priceFull: 120 },
  { name: 'Jeera Rice', category: 'Rice & Biryani', isVeg: true, hasHalfFull: true, priceHalf: 90, priceFull: 150 },
  { name: 'Veg Biryani', category: 'Rice & Biryani', isVeg: true, hasHalfFull: true, priceHalf: 130, priceFull: 220 },
  { name: 'Chicken Biryani', category: 'Rice & Biryani', isVeg: false, hasHalfFull: true, priceHalf: 180, priceFull: 320 },
  // Breads
  { name: 'Tandoori Roti', category: 'Breads', isVeg: true, hasHalfFull: false, priceFull: 20 },
  { name: 'Butter Roti', category: 'Breads', isVeg: true, hasHalfFull: false, priceFull: 25 },
  { name: 'Plain Naan', category: 'Breads', isVeg: true, hasHalfFull: false, priceFull: 40 },
  { name: 'Butter Naan', category: 'Breads', isVeg: true, hasHalfFull: false, priceFull: 50 },
  { name: 'Garlic Naan', category: 'Breads', isVeg: true, hasHalfFull: false, priceFull: 65 },
  { name: 'Laccha Paratha', category: 'Breads', isVeg: true, hasHalfFull: false, priceFull: 55 },
  // Sides & Raita
  { name: 'Boondi Raita', category: 'Sides & Raita', isVeg: true, hasHalfFull: false, priceFull: 60 },
  { name: 'Green Salad', category: 'Sides & Raita', isVeg: true, hasHalfFull: false, priceFull: 50 },
  { name: 'Roasted Papad', category: 'Sides & Raita', isVeg: true, hasHalfFull: false, priceFull: 25 },
  // Drinks & Dessert
  { name: 'Masala Chaas', category: 'Drinks & Dessert', isVeg: true, hasHalfFull: false, priceFull: 40 },
  { name: 'Sweet Lassi', category: 'Drinks & Dessert', isVeg: true, hasHalfFull: false, priceFull: 70 },
  { name: 'Cold Drink', category: 'Drinks & Dessert', isVeg: true, hasHalfFull: false, priceFull: 45 },
  { name: 'Gulab Jamun (2 pcs)', category: 'Drinks & Dessert', isVeg: true, hasHalfFull: false, priceFull: 60 },
];

async function createRazorpayQrCode({ amount, orderNumber, description }) {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

  if (!keyId || !keySecret) {
    return null;
  }

  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const closeBy = Math.floor(Date.now() / 1000) + 30 * 60; // Expires in 30 mins

  const response = await fetch('https://api.razorpay.com/v1/payments/qr_codes', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'upi_qr',
      name: description || orderNumber,
      usage: 'single_use',
      fixed_amount: true,
      payment_amount: Math.round(Number(amount) * 100), // paise
      description: `Dine-in Bill ${orderNumber}`,
      close_by: closeBy,
      notes: {
        orderNumber,
        source: 'tiffindesk-pos',
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.image_url) {
    throw new Error(data?.error?.description || `Razorpay QR error (${response.status})`);
  }

  return {
    provider: 'razorpay',
    razorpayQrId: data.id || '',
    qrImageUrl: data.image_url,
  };
}

// GET /api/pos/menu — returns available restaurant dine-in items (auto-seeds demo menu if empty)
router.get('/menu', async (_req, res, next) => {
  try {
    const count = await MenuItem.countDocuments();
    if (count === 0) {
      await MenuItem.insertMany(DEMO_MENU_ITEMS);
    }

    const items = await MenuItem.find({ isAvailable: true })
      .sort({ category: 1, name: 1 })
      .lean();

    return res.json({ items });
  } catch (error) {
    return next(error);
  }
});

// POST /api/pos/menu — add a new restaurant menu item (available to both employee & admin)
router.post('/menu', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const category = String(req.body.category || 'Veg Main').trim();
    const isVeg = Boolean(req.body.isVeg);
    const hasHalfFull = Boolean(req.body.hasHalfFull);
    const priceFull = Number(req.body.priceFull);
    const priceHalf = hasHalfFull ? Number(req.body.priceHalf) : null;

    if (!name) {
      return res.status(400).json({ message: 'Item name is required.' });
    }
    if (!Number.isFinite(priceFull) || priceFull <= 0) {
      return res.status(400).json({ message: 'Full / Regular price must be greater than 0.' });
    }
    if (hasHalfFull && (!Number.isFinite(priceHalf) || priceHalf <= 0)) {
      return res.status(400).json({ message: 'Half price must be greater than 0.' });
    }

    const item = await MenuItem.create({
      name,
      category,
      isVeg,
      hasHalfFull,
      priceHalf,
      priceFull,
      isAvailable: true,
    });

    return res.status(201).json({ message: `"${item.name}" added to menu.`, item });
  } catch (error) {
    return next(error);
  }
});

// PUT /api/pos/menu/:id — Admin only: edit an existing restaurant menu item
router.put('/menu/:id', requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const category = String(req.body.category || 'Veg Main').trim();
    const isVeg = Boolean(req.body.isVeg);
    const hasHalfFull = Boolean(req.body.hasHalfFull);
    const priceFull = Number(req.body.priceFull);
    const priceHalf = hasHalfFull ? Number(req.body.priceHalf) : null;

    if (!name) {
      return res.status(400).json({ message: 'Item name is required.' });
    }
    if (!Number.isFinite(priceFull) || priceFull <= 0) {
      return res.status(400).json({ message: 'Full / Regular price must be greater than 0.' });
    }
    if (hasHalfFull && (!Number.isFinite(priceHalf) || priceHalf <= 0)) {
      return res.status(400).json({ message: 'Half price must be greater than 0.' });
    }

    const item = await MenuItem.findByIdAndUpdate(
      req.params.id,
      { name, category, isVeg, hasHalfFull, priceHalf, priceFull },
      { new: true, runValidators: true }
    );
    if (!item) {
      return res.status(404).json({ message: 'Menu item not found.' });
    }

    return res.json({ message: `"${item.name}" updated.`, item });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/pos/menu/:id — Admin only: remove a restaurant menu item
router.delete('/menu/:id', requireAdmin, async (req, res, next) => {
  try {
    const item = await MenuItem.findByIdAndDelete(req.params.id);
    if (!item) {
      return res.status(404).json({ message: 'Menu item not found.' });
    }
    return res.json({ message: `"${item.name}" removed from menu.` });
  } catch (error) {
    return next(error);
  }
});

// GET /api/pos/orders — recent dine-in orders
router.get('/orders', async (_req, res, next) => {
  try {
    const orders = await PosOrder.find({})
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return res.json({ orders });
  } catch (error) {
    return next(error);
  }
});

// POST /api/pos/orders — finalize dine-in bill and generate Razorpay QR (or UPI QR fallback)
router.post('/orders', async (req, res, next) => {
  try {
    const { items, tableLabel } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Please add at least one item to finalize the bill.' });
    }

    const requestedItems = [];
    for (const raw of items) {
      const id = raw?.menuItemId;
      const quantity = Number(raw?.quantity);
      const portion = ['Half', 'Full', 'Regular'].includes(raw?.portion) ? raw.portion : 'Regular';

      if (!id || !mongoose.isValidObjectId(id)) {
        return res.status(400).json({ message: 'Each order line must include a valid menuItemId.' });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        return res.status(400).json({ message: 'Item quantity must be a whole number between 1 and 100.' });
      }
      requestedItems.push({ menuItemId: String(id), portion, quantity });
    }

    const uniqueIds = [...new Set(requestedItems.map((i) => i.menuItemId))];
    const dbItems = await MenuItem.find({
      _id: { $in: uniqueIds },
      isAvailable: true,
    }).lean();
    const dbMap = new Map(dbItems.map((d) => [String(d._id), d]));

    const normalizedItems = [];
    let subtotal = 0;

    for (const reqItem of requestedItems) {
      const dbItem = dbMap.get(reqItem.menuItemId);
      if (!dbItem) {
        return res.status(400).json({ message: 'One or more selected menu items are unavailable.' });
      }

      let resolvedPortion = reqItem.portion;
      let unitPrice;
      if (dbItem.hasHalfFull && reqItem.portion === 'Half') {
        resolvedPortion = 'Half';
        unitPrice = Number(dbItem.priceHalf);
      } else {
        resolvedPortion = dbItem.hasHalfFull ? 'Full' : 'Regular';
        unitPrice = Number(dbItem.priceFull);
      }

      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return res.status(400).json({ message: `Invalid configured price for "${dbItem.name}".` });
      }

      const lineTotal = unitPrice * reqItem.quantity;
      subtotal += lineTotal;
      normalizedItems.push({
        menuItemId: dbItem._id,
        name: dbItem.name,
        portion: resolvedPortion,
        unitPrice,
        quantity: reqItem.quantity,
        lineTotal,
      });
    }

    if (normalizedItems.length === 0 || subtotal <= 0) {
      return res.status(400).json({ message: 'Bill total must be greater than zero.' });
    }

    const suffix = String(Date.now()).slice(-6);
    const orderNumber = `ORD-${suffix}`;
    const settings = await RestaurantSettings.getSingleton();

    let paymentProvider = 'upi-fallback';
    let razorpayQrId = '';
    let qrImageUrl = '';
    let upiString = '';

    // Try Razorpay QR API first when credentials are configured
    try {
      const rzp = await createRazorpayQrCode({
        amount: subtotal,
        orderNumber,
        description: `${settings.restaurantName || 'TiffinDesk'} • ${tableLabel || 'Walk-in'}`,
      });
      if (rzp) {
        paymentProvider = rzp.provider;
        razorpayQrId = rzp.razorpayQrId;
        qrImageUrl = rzp.qrImageUrl;
      }
    } catch (rzpErr) {
      console.error('Razorpay QR error, falling back to UPI QR:', rzpErr.message);
    }

    // Fallback to scannable dynamic UPI QR (uses configured Restaurant UPI ID or demo handle)
    if (!qrImageUrl) {
      const fallbackUpi = settings.upiId || 'restaurant.demo@upi';
      const qr = await generateUpiQrDataUrl({
        upiId: fallbackUpi,
        restaurantName: settings.restaurantName || 'TiffinDesk Kitchen',
        amount: subtotal,
      });
      qrImageUrl = qr.dataUrl;
      upiString = qr.upiString;
      paymentProvider = 'upi-fallback';
    }

    const order = await PosOrder.create({
      orderNumber,
      tableLabel: String(tableLabel || 'Walk-in').trim() || 'Walk-in',
      createdBy: req.admin._id,
      items: normalizedItems,
      subtotal,
      totalAmount: subtotal,
      paymentStatus: 'Pending',
      paymentProvider,
      razorpayQrId,
      qrImageUrl,
    });

    return res.status(201).json({
      order,
      upiString,
      restaurantName: settings.restaurantName || 'TiffinDesk Kitchen',
      upiId: settings.upiId || 'restaurant.demo@upi',
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/pos/orders/:id/pay — mark dine-in order Paid
router.patch('/orders/:id/pay', async (req, res, next) => {
  try {
    const order = await PosOrder.findByIdAndUpdate(
      req.params.id,
      { paymentStatus: 'Paid', paidAt: new Date() },
      { new: true }
    );
    if (!order) {
      return res.status(404).json({ message: 'Order not found.' });
    }
    return res.json({ order, message: `Order ${order.orderNumber} marked as Paid.` });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
