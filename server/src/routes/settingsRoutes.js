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

// POST /api/settings/test-whatsapp — true background Meta Cloud API test to a single phone number
router.post('/test-whatsapp', async (req, res) => {
  const testPhone = String(req.body?.testPhone || '').trim();
  if (!testPhone) {
    return res.status(400).json({
      ok: false,
      message: 'Please enter a Test Phone Number (e.g. 9876543210 or 919876543210).',
    });
  }

  const { sendMonthlyBill, formatWhatsAppNumber } = require('../../services/whatsappService');
  const { buildUpiIntentString } = require('../utils/upiQr');
  const settings = await RestaurantSettings.getSingleton();

  const now = new Date();
  const sampleInvoice = {
    _id: '000000000000000000000001',
    month: now.getUTCMonth() + 1,
    year: now.getUTCFullYear(),
    totalDelivered: 22,
    totalSkipped: 3,
    extraCharges: 120,
    totalAmount: 2760,
    paymentStatus: 'Pending',
  };
  const sampleCustomer = {
    name: 'Test Recipient',
    whatsappNumber: formatWhatsAppNumber(testPhone),
    planType: 'Both',
    pricePerTiffin: 120,
  };

  const upiString = buildUpiIntentString({
    upiId: settings.upiId || 'test@upi',
    restaurantName: settings.restaurantName || 'TiffinDesk Kitchen',
    amount: sampleInvoice.totalAmount,
  });

  // Silently generate PNG bill/QR image on backend
  let cardFullPath = '';
  let imageGenError = null;
  try {
    const { generateBillCardImage } = require('../../services/billCardGenerator');
    const card = await generateBillCardImage(sampleInvoice, sampleCustomer, settings);
    cardFullPath = card.fullPath;
  } catch (err) {
    imageGenError = err.message;
    console.warn('[TestWhatsApp] Silent PNG gen failed:', err.message);
  }

  try {
    const result = await sendMonthlyBill(sampleCustomer, sampleInvoice, cardFullPath, {
      restaurantName: settings.restaurantName || 'TiffinDesk Kitchen',
      upiId: settings.upiId,
      upiString,
    });

    console.log('[TestWhatsApp] RESULT:', JSON.stringify(result));
    return res.status(200).json({
      ok: true,
      message:
        result.mode === 'image'
          ? `WhatsApp bill image sent! message_id: ${result.messageId}`
          : `Sent as plain text fallback (image upload failed). message_id: ${result.messageId}`,
      to: result.to,
      mode: result.mode,
      mediaId: result.mediaId,
      messageId: result.messageId,
      imageGenError,
      imageUploadError: result.imageUploadError,
      metaResponse: result.metaResponse,
    });
  } catch (err) {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    const errorPayload = err.metaError || {
      code: err.code || 'WHATSAPP_SEND_ERROR',
      message: err.message,
    };
    console.error('[TestWhatsApp] ERROR:', JSON.stringify(errorPayload));
    return res.status(status).json({
      ok: false,
      message: errorPayload.message,
      to: sampleCustomer.whatsappNumber,
      error: errorPayload,
      imageGenError,
    });
  }
});

module.exports = router;
