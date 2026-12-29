const express = require('express');
const Customer = require('../models/Customer');
const DailyLog = require('../models/DailyLog');
const Invoice = require('../models/Invoice');
const RestaurantSettings = require('../models/RestaurantSettings');
const { generateUpiQrDataUrl, buildUpiIntentString } = require('../utils/upiQr');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect, requireAdmin);

async function computeMonthlyBilling(month, year, { persistInvoices = false } = {}) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const [activeCustomers, monthLogs, existingInvoices, settings] = await Promise.all([
    Customer.find({ isActive: true }).sort({ name: 1 }),
    DailyLog.find({ date: { $gte: start, $lt: end } }).select(
      'customerId status extraItems mealType date'
    ),
    Invoice.find({ month, year }),
    RestaurantSettings.getSingleton(),
  ]);

  const logsByCustomer = new Map();
  for (const log of monthLogs) {
    const key = String(log.customerId);
    if (!logsByCustomer.has(key)) logsByCustomer.set(key, []);
    logsByCustomer.get(key).push(log);
  }

  const invoiceByCustomer = new Map();
  for (const inv of existingInvoices) {
    invoiceByCustomer.set(String(inv.customerId), inv);
  }

  const rows = [];
  const summary = {
    customerCount: 0,
    totalDelivered: 0,
    totalSkipped: 0,
    totalExtraCharges: 0,
    totalPayable: 0,
    totalCollected: 0,
    totalPending: 0,
  };

  for (const customer of activeCustomers) {
    const cid = String(customer._id);
    const logs = logsByCustomer.get(cid) || [];

    let totalDelivered = 0;
    let totalSkipped = 0;
    let lunchDelivered = 0;
    let dinnerDelivered = 0;
    let lunchSkipped = 0;
    let dinnerSkipped = 0;
    let extraCharges = 0;

    for (const log of logs) {
      if (log.status === 'Delivered') {
        totalDelivered += 1;
        if (log.mealType === 'Lunch') lunchDelivered += 1;
        else if (log.mealType === 'Dinner') dinnerDelivered += 1;
        if (Array.isArray(log.extraItems)) {
          extraCharges += log.extraItems.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
        }
      } else if (log.status === 'Skipped') {
        totalSkipped += 1;
        if (log.mealType === 'Lunch') lunchSkipped += 1;
        else if (log.mealType === 'Dinner') dinnerSkipped += 1;
      }
    }

    const pricePerTiffin = Number(customer.pricePerTiffin) || 0;
    const tiffinCharges = totalDelivered * pricePerTiffin;
    const totalAmount = tiffinCharges + extraCharges;

    let invoice = invoiceByCustomer.get(cid);
    let upiString = buildUpiIntentString({
      upiId: settings.upiId,
      restaurantName: settings.restaurantName,
      amount: totalAmount,
    });
    let upiQrDataUrl = invoice ? invoice.upiQrDataUrl : '';

    if (persistInvoices) {
      const qrResult = await generateUpiQrDataUrl({
        upiId: settings.upiId,
        restaurantName: settings.restaurantName,
        amount: totalAmount,
      });
      upiString = qrResult.upiString;
      upiQrDataUrl = qrResult.dataUrl;

      if (invoice) {
        invoice.totalDelivered = totalDelivered;
        invoice.totalSkipped = totalSkipped;
        invoice.extraCharges = extraCharges;
        invoice.totalAmount = totalAmount;
        invoice.upiQrDataUrl = upiQrDataUrl;
        await invoice.save();
      } else {
        invoice = await Invoice.create({
          customerId: customer._id,
          month,
          year,
          totalDelivered,
          totalSkipped,
          extraCharges,
          totalAmount,
          upiQrDataUrl,
          paymentStatus: 'Pending',
        });
      }
    }

    const paymentStatus = invoice ? invoice.paymentStatus : 'Pending';
    const paidAt = invoice ? invoice.paidAt : null;

    rows.push({
      customerId: customer._id,
      customerName: customer.name,
      whatsappNumber: customer.whatsappNumber,
      planType: customer.planType,
      mealPreference: customer.mealPreference,
      pricePerTiffin,
      totalDelivered,
      totalSkipped,
      lunchDelivered,
      dinnerDelivered,
      lunchSkipped,
      dinnerSkipped,
      tiffinCharges,
      extraCharges,
      totalAmount,
      paymentStatus,
      paidAt,
      invoiceId: invoice ? invoice._id : null,
      upiQrDataUrl: upiQrDataUrl || '',
      upiString: upiString || '',
      invoicePdfPath: invoice ? invoice.invoicePdfPath || '' : '',
      billCardImageUrl: invoice ? invoice.billCardImageUrl || '' : '',
      whatsappSendStatus: invoice ? invoice.whatsappSendStatus || 'Not Sent' : 'Not Sent',
      lastSentAt: invoice ? invoice.lastSentAt || null : null,
      lastSendError: invoice ? invoice.lastSendError || '' : '',
    });

    summary.customerCount += 1;
    summary.totalDelivered += totalDelivered;
    summary.totalSkipped += totalSkipped;
    summary.totalExtraCharges += extraCharges;
    summary.totalPayable += totalAmount;
    if (paymentStatus === 'Paid') summary.totalCollected += totalAmount;
    else summary.totalPending += totalAmount;
  }

  return {
    month,
    year,
    upiConfigured: Boolean(settings.upiId),
    restaurantName: settings.restaurantName,
    upiId: settings.upiId,
    summary,
    report: rows,
  };
}

function parseMonthYear(source) {
  const now = new Date();
  const month = Number(source.month || now.getUTCMonth() + 1);
  const year = Number(source.year || now.getUTCFullYear());
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { error: 'Month must be an integer between 1 and 12.' };
  }
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    return { error: 'Year must be a valid 4-digit year.' };
  }
  return { month, year };
}

// GET /api/billing/calculate?month=12&year=2026
router.get('/calculate', async (req, res, next) => {
  try {
    const parsed = parseMonthYear(req.query);
    if (parsed.error) return res.status(400).json({ message: parsed.error });

    const data = await computeMonthlyBilling(parsed.month, parsed.year, {
      persistInvoices: req.query.save === 'true',
    });
    return res.json(data);
  } catch (error) {
    return next(error);
  }
});

// POST /api/billing/calculate  { month, year } — computes, generates UPI QR & syncs Invoices
router.post('/calculate', async (req, res, next) => {
  try {
    const parsed = parseMonthYear(req.body);
    if (parsed.error) return res.status(400).json({ message: parsed.error });

    const data = await computeMonthlyBilling(parsed.month, parsed.year, {
      persistInvoices: true,
    });
    return res.json({
      message: data.upiConfigured
        ? 'Invoices synced with dynamic UPI QR codes.'
        : 'Invoices synced. Add your UPI ID in Settings to generate payment QR codes.',
      ...data,
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/billing/test-auto-billing — admin-only manual trigger for full month-end flow
router.post('/test-auto-billing', async (req, res, next) => {
  try {
    const { runMonthlyBillingJob } = require('../../jobs/monthlyBillingJob');
    const month = req.body?.month ? Number(req.body.month) : undefined;
    const year = req.body?.year ? Number(req.body.year) : undefined;
    const result = await runMonthlyBillingJob({ month, year, force: true });
    return res.json({
      message: `Auto-billing test complete: ${result.cardsGenerated} card(s) generated, ${result.sentCount} sent, ${result.simulatedCount} simulated, ${result.failedCount} failed.`,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
module.exports.computeMonthlyBilling = computeMonthlyBilling;
