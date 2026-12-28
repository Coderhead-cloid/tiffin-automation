const fs = require('fs');
const path = require('path');
const express = require('express');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const RestaurantSettings = require('../models/RestaurantSettings');
const { generateUpiQrDataUrl, buildUpiIntentString } = require('../utils/upiQr');
const { sendMonthlyBill, sendPaymentReceipt } = require('../../services/whatsappService');
const { computeMonthlyBilling } = require('./billingRoutes');
const { protect } = require('../middleware/auth');

const INVOICES_DIR = process.env.VERCEL
  ? path.join('/tmp', 'invoices')
  : path.join(__dirname, '..', '..', 'invoices');
const BILL_CARDS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'bill-cards')
  : path.join(__dirname, '..', '..', 'uploads', 'bill-cards');

const router = express.Router();
router.use(protect);

// GET /api/invoices?month=&year=&paymentStatus=
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.month) filter.month = Number(req.query.month);
    if (req.query.year) filter.year = Number(req.query.year);
    if (req.query.paymentStatus && ['Pending', 'Paid'].includes(req.query.paymentStatus)) {
      filter.paymentStatus = req.query.paymentStatus;
    }

    const invoices = await Invoice.find(filter)
      .populate('customerId', 'name whatsappNumber planType pricePerTiffin')
      .sort({ year: -1, month: -1, createdAt: -1 });

    return res.json({ invoices });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/invoices/:id/status — on marking Paid, auto-generates PDF receipt & updates Bill Card PNG
router.patch('/:id/status', async (req, res, next) => {
  try {
    const { paymentStatus } = req.body;
    if (!['Pending', 'Paid'].includes(paymentStatus)) {
      return res.status(400).json({ message: 'Invalid payment status.' });
    }

    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    invoice.paymentStatus = paymentStatus;
    invoice.paidAt = paymentStatus === 'Paid' ? new Date() : null;

    const customer = await Customer.findById(invoice.customerId);
    const settings = await RestaurantSettings.getSingleton();
    let receiptResult = null;

    if (customer) {
      // Regenerate branded Bill Card PNG to reflect PAID / PENDING status
      const { generateBillCardImage } = require('../../services/billCardGenerator');
      const card = await generateBillCardImage(invoice, customer, settings);
      invoice.billCardImageUrl = card.relativePath;
      if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;

      if (paymentStatus === 'Paid') {
        const { generateInvoicePdf } = require('../utils/invoicePdf');
        const pdf = await generateInvoicePdf(invoice, customer);
        invoice.invoicePdfPath = pdf.relativePath;

        const baseUrl = (
          process.env.PUBLIC_SERVER_URL ||
          (process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
            : '') ||
          'http://localhost:5000'
        ).replace(/\/$/, '');
        const pdfUrl = `${baseUrl}/api/invoices/${invoice._id}/pdf`;

        try {
          receiptResult = await sendPaymentReceipt(customer, invoice, pdfUrl, {
            restaurantName: settings.restaurantName,
          });
        } catch (waErr) {
          receiptResult = { sent: false, mode: 'error', error: waErr.message };
        }
      }
    }

    await invoice.save();
    await invoice.populate('customerId', 'name whatsappNumber planType pricePerTiffin');

    return res.json({
      message:
        paymentStatus === 'Paid'
          ? receiptResult?.sent
            ? 'Marked Paid, PDF generated & receipt sent on WhatsApp!'
            : 'Invoice marked as Paid and PDF receipt generated.'
          : 'Invoice marked as Pending.',
      invoice,
      whatsapp: receiptResult,
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/invoices/:id/qr — regenerate dynamic UPI QR code for an invoice
router.post('/:id/qr', async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    const settings = await RestaurantSettings.getSingleton();
    if (!settings.upiId) {
      return res.status(400).json({
        message: 'Please configure your Restaurant UPI ID in Settings first.',
      });
    }

    const { upiString, dataUrl } = await generateUpiQrDataUrl({
      upiId: settings.upiId,
      restaurantName: settings.restaurantName,
      amount: invoice.totalAmount,
    });

    invoice.upiQrDataUrl = dataUrl;
    await invoice.save();

    return res.json({ upiString, upiQrDataUrl: dataUrl, invoice });
  } catch (error) {
    return next(error);
  }
});

// GET /api/invoices/:id/card-image — preview or download branded PNG Bill Card (800x1100)
router.get('/:id/card-image', async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    const customer = await Customer.findById(invoice.customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found for this invoice.' });
    }

    let fullPath = invoice.billCardImageUrl
      ? path.join(BILL_CARDS_DIR, path.basename(invoice.billCardImageUrl))
      : '';

    if (!fullPath || !fs.existsSync(fullPath) || req.query.refresh === 'true') {
      const settings = await RestaurantSettings.getSingleton();
      const { generateBillCardImage } = require('../../services/billCardGenerator');
      const card = await generateBillCardImage(invoice, customer, settings);
      invoice.billCardImageUrl = card.relativePath;
      if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;
      await invoice.save();
      fullPath = card.fullPath;
    }

    const fileName = path.basename(fullPath);
    res.setHeader('Content-Type', 'image/png');
    if (req.query.download === 'true') {
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    }
    return res.sendFile(fullPath);
  } catch (error) {
    return next(error);
  }
});

// POST /api/invoices/:id/send-bill — generate Bill Card PNG & send via dual-mode WhatsApp service
router.post('/:id/send-bill', async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    const customer = await Customer.findById(invoice.customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found for this invoice.' });
    }

    const settings = await RestaurantSettings.getSingleton();

    // Always ensure a fresh Bill Card PNG exists before sending
    const { generateBillCardImage } = require('../../services/billCardGenerator');
    const card = await generateBillCardImage(invoice, customer, settings);
    invoice.billCardImageUrl = card.relativePath;
    if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;

    try {
      const result = await sendMonthlyBill(customer, invoice, card.relativePath, {
        restaurantName: settings.restaurantName,
        upiId: settings.upiId,
        upiString: buildUpiIntentString({
          upiId: settings.upiId,
          restaurantName: settings.restaurantName,
          amount: invoice.totalAmount,
        }),
      });

      invoice.whatsappSendStatus = 'Sent';
      invoice.lastSentAt = new Date();
      invoice.lastSendError = result.simulated
        ? 'Simulated (WHATSAPP_TOKEN not configured)'
        : '';
      await invoice.save();

      return res.json({
        message: result.sent
          ? `Bill Card sent to ${customer.name} via WhatsApp Cloud API!`
          : `Simulated send for ${customer.name} (configure WHATSAPP_TOKEN in .env for live sending).`,
        invoice,
        ...result,
      });
    } catch (waErr) {
      invoice.whatsappSendStatus = 'Failed';
      invoice.lastSentAt = new Date();
      invoice.lastSendError = waErr.message;
      await invoice.save();
      throw waErr;
    }
  } catch (error) {
    return next(error);
  }
});

// POST /api/invoices/send-all-unsent — bulk send Bill Cards for all unsent invoices in a month
router.post('/send-all-unsent', async (req, res, next) => {
  try {
    const now = new Date();
    const month = Number(req.body?.month || now.getUTCMonth() + 1);
    const year = Number(req.body?.year || now.getUTCFullYear());

    // Ensure invoices are calculated & synced first
    const billing = await computeMonthlyBilling(month, year, { persistInvoices: true });
    const settings = await RestaurantSettings.getSingleton();

    let sentCount = 0;
    let simulatedCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const row of billing.report) {
      if (!row.invoiceId) continue;
      if (row.whatsappSendStatus === 'Sent') {
        skippedCount += 1;
        continue;
      }
      if ((row.totalAmount || 0) <= 0) {
        skippedCount += 1;
        continue;
      }

      const [invoice, customer] = await Promise.all([
        Invoice.findById(row.invoiceId),
        Customer.findById(row.customerId),
      ]);
      if (!invoice || !customer) continue;

      try {
        const { generateBillCardImage } = require('../../services/billCardGenerator');
        const card = await generateBillCardImage(invoice, customer, settings);
        invoice.billCardImageUrl = card.relativePath;
        if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;

        const result = await sendMonthlyBill(customer, invoice, card.relativePath, {
          restaurantName: settings.restaurantName,
        });

        invoice.whatsappSendStatus = 'Sent';
        invoice.lastSentAt = new Date();
        invoice.lastSendError = result.simulated
          ? 'Simulated (WHATSAPP_TOKEN not configured)'
          : '';
        await invoice.save();

        if (result.simulated) simulatedCount += 1;
        else sentCount += 1;
      } catch (err) {
        failedCount += 1;
        invoice.whatsappSendStatus = 'Failed';
        invoice.lastSentAt = new Date();
        invoice.lastSendError = err.message;
        await invoice.save();
      }
    }

    return res.json({
      message: `Batch complete: ${sentCount} sent, ${simulatedCount} simulated, ${failedCount} failed, ${skippedCount} skipped.`,
      sentCount,
      simulatedCount,
      failedCount,
      skippedCount,
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/invoices/:id/pdf — download generated PDF invoice/receipt (creates if missing)
router.get('/:id/pdf', async (req, res, next) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    const customer = await Customer.findById(invoice.customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found for this invoice.' });
    }

    let fullPath = invoice.invoicePdfPath
      ? path.join(INVOICES_DIR, path.basename(invoice.invoicePdfPath))
      : '';

    if (!fullPath || !fs.existsSync(fullPath) || req.query.refresh === 'true') {
      const { generateInvoicePdf } = require('../utils/invoicePdf');
      const pdf = await generateInvoicePdf(invoice, customer);
      invoice.invoicePdfPath = pdf.relativePath;
      await invoice.save();
      fullPath = pdf.fullPath;
    }

    const fileName = path.basename(fullPath);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    return res.sendFile(fullPath);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
