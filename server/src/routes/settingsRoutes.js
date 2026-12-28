const express = require('express');
const RestaurantSettings = require('../models/RestaurantSettings');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect, requireAdmin);

// GET /api/settings
router.get('/', async (_req, res, next) => {
  try {
    const settings = await RestaurantSettings.getSingleton();
    return res.json({ settings });
  } catch (error) {
    return next(error);
  }
});

// PUT /api/settings
router.put('/', async (req, res, next) => {
  try {
    const {
      restaurantName,
      upiId,
      contactNumber,
      address,
      autoSendWhatsappEnabled,
      autoSendTime,
    } = req.body;

    if (!restaurantName || !String(restaurantName).trim()) {
      return res.status(400).json({ message: 'Restaurant name is required.' });
    }

    const cleanUpi = String(upiId || '').trim();
    if (cleanUpi && !cleanUpi.includes('@')) {
      return res.status(400).json({ message: 'Please enter a valid UPI ID (e.g. name@upi).' });
    }

    const cleanTime = String(autoSendTime || '20:00').trim();
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(cleanTime)) {
      return res.status(400).json({ message: 'Send time must be in HH:MM (24-hour) format.' });
    }

    const settings = await RestaurantSettings.findOneAndUpdate(
      { key: 'default' },
      {
        key: 'default',
        restaurantName: String(restaurantName).trim(),
        upiId: cleanUpi,
        contactNumber: String(contactNumber || '').trim(),
        address: String(address || '').trim(),
        autoSendWhatsappEnabled: Boolean(autoSendWhatsappEnabled),
        autoSendTime: cleanTime,
      },
      { new: true, upsert: true, runValidators: true }
    );

    // Reschedule daily month-end cron job to match the updated time immediately (local server only)
    if (!process.env.VERCEL) {
      const { rescheduleMonthlyBillingCron } = require('../../jobs/monthlyBillingJob');
      await rescheduleMonthlyBillingCron();
    }

    return res.json({ message: 'Restaurant settings saved.', settings });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
