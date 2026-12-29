const express = require('express');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const RestaurantSettings = require('../models/RestaurantSettings');
const { generateUpiQrDataUrl, buildUpiIntentString } = require('../utils/upiQr');
const { sendMonthlyBill, sendPaymentReceipt } = require('../../services/whatsappService');
const { computeMonthlyBilling } = require('./billingRoutes');
const { signReceiptUrl, verifyReceiptSignature } = require('../utils/signedPdfToken');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// GET /api/invoices/:id/receipt?exp=&sig= — signed expiring download link for WhatsApp receipts
router.get('/:id/receipt', async (req, res, next) => {
  try {
    const { exp, sig } = req.query;
    if (!verifyReceiptSignature(req.params.id, exp, sig)) {
      return res.status(401).json({ message: 'Invalid or expired receipt link.' });
    }

    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    const customer = await Customer.findById(invoice.customerId);
    if (!customer) {
      return res.status(404).json({ message: 'Customer not found for this invoice.' });
    }

    const { generateInvoicePdfBuffer } = require('../utils/invoicePdf');
    const { buffer, fileName } = await generateInvoicePdfBuffer(invoice, customer);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (error) {
    return next(error);
  }
});

router.use(protect, requireAdmin);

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

// PATCH /api/invoices/:id/status — on marking Paid, auto-generates PDF receipt & sends WhatsApp receipt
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

    if (customer && paymentStatus === 'Paid') {
      try {
        const { generateInvoicePdf } = require('../utils/invoicePdf');
        const pdf = await generateInvoicePdf(invoice, customer);
        invoice.invoicePdfPath = pdf.relativePath;
      } catch (pdfErr) {
        console.error('PDF generation warning:', pdfErr.message);
      }

      const baseUrl = (
        process.env.PUBLIC_SERVER_URL ||
        (process.env.VERCEL_PROJECT_PRODUCTION_URL
          ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
          : '') ||
        'http://localhost:5000'
      ).replace(/\/$/, '');
      const signedPath = signReceiptUrl(invoice._id);
      const pdfUrl = signedPath ? `${baseUrl}${signedPath}` : '';

      try {
        receiptResult = await sendPaymentReceipt(customer, invoice, pdfUrl, {
          restaurantName: settings.restaurantName,
        });
      } catch (waErr) {
        receiptResult = { sent: false, mode: 'error', error: waErr.message };
      }
    }

    await invoice.save();
    await invoice.populate('customerId', 'name whatsappNumber planType pricePerTiffin');

    return res.json({
      message:
        paymentStatus === 'Paid'
          ? receiptResult?.sent
            ? 'Marked Paid, PDF generated & receipt sent on WhatsApp!'
            : 'Invoice marked as Paid and PDF receipt is ready.'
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

// POST /api/invoices/:id/send-bill — send bill quotation on WhatsApp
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
    const upiString = buildUpiIntentString({
      upiId: settings.upiId,
      restaurantName: settings.restaurantName,
      amount: invoice.totalAmount,
    });

    // Silently generate bill/QR PNG on backend for WhatsApp attachment (never displayed in UI)
    let cardFullPath = '';
    try {
      const { generateBillCardImage } = require('../../services/billCardGenerator');
      const card = await generateBillCardImage(invoice, customer, settings);
      invoice.billCardImageUrl = card.relativePath;
      if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;
      cardFullPath = card.fullPath;
    } catch (cardErr) {
      console.warn('[SendBill] Silent image gen failed:', cardErr.message);
    }

    try {
      const result = await sendMonthlyBill(customer, invoice, cardFullPath, {
        restaurantName: settings.restaurantName,
        upiId: settings.upiId,
        upiString,
      });

      invoice.whatsappSendStatus = result.sent ? 'Sent' : 'Failed';
      invoice.lastSentAt = new Date();
      invoice.lastSendError = result.sent ? '' : 'Meta API did not return a message_id.';
      await invoice.save();

      return res.status(result.sent ? 200 : 502).json({
        ok: result.sent,
        message: result.sent
          ? result.mode === 'image'
            ? `Bill image sent to ${customer.name} via WhatsApp! (${result.messageId})`
            : `Bill sent as text fallback to ${customer.name}. (${result.messageId})`
          : 'WhatsApp API did not confirm delivery.',
        invoice,
        ...result,
      });
    } catch (waErr) {
      const errDetail = waErr.metaError || { code: waErr.code, message: waErr.message };
      invoice.whatsappSendStatus = 'Failed';
      invoice.lastSentAt = new Date();
      invoice.lastSendError = errDetail.message;
      await invoice.save();

      return res.status(waErr.statusCode && waErr.statusCode >= 400 ? waErr.statusCode : 500).json({
        ok: false,
        message: errDetail.message,
        error: errDetail,
        invoice,
      });
    }
  } catch (error) {
    return next(error);
  }
});

// POST /api/invoices/send-selected — send fresh monthly bills to selected customers (or all)
router.post('/send-selected', async (req, res, next) => {
  try {
    const now = new Date();
    const month = Number(req.body?.month || now.getUTCMonth() + 1);
    const year = Number(req.body?.year || now.getUTCFullYear());
    const customerIds = Array.isArray(req.body?.customerIds)
      ? req.body.customerIds.map(String)
      : [];

    if (customerIds.length === 0) {
      return res.status(400).json({ message: 'Please select at least one customer.' });
    }

    const selectedSet = new Set(customerIds);
    // Always recalculate fresh monthly totals before sending
    const billing = await computeMonthlyBilling(month, year, { persistInvoices: true });
    const settings = await RestaurantSettings.getSingleton();

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    const results = [];

    for (const row of billing.report) {
      if (!selectedSet.has(String(row.customerId))) continue;
      if (!row.invoiceId || (row.totalAmount || 0) <= 0) {
        skippedCount += 1;
        results.push({ customerName: row.customerName, status: 'Skipped', reason: 'Zero payable amount' });
        continue;
      }

      const [invoice, customer] = await Promise.all([
        Invoice.findById(row.invoiceId),
        Customer.findById(row.customerId),
      ]);
      if (!invoice || !customer) continue;

      let cardFullPath = '';
      try {
        const { generateBillCardImage } = require('../../services/billCardGenerator');
        const card = await generateBillCardImage(invoice, customer, settings);
        invoice.billCardImageUrl = card.relativePath;
        if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;
        cardFullPath = card.fullPath;
      } catch (cardErr) {
        console.warn('[SendSelected] Silent image gen failed:', cardErr.message);
      }

      try {
        const result = await sendMonthlyBill(customer, invoice, cardFullPath, {
          restaurantName: settings.restaurantName,
          upiId: settings.upiId,
          upiString: buildUpiIntentString({
            upiId: settings.upiId,
            restaurantName: settings.restaurantName,
            amount: invoice.totalAmount,
          }),
          lunchDelivered: row.lunchDelivered,
          dinnerDelivered: row.dinnerDelivered,
        });

        invoice.whatsappSendStatus = result.sent ? 'Sent' : 'Failed';
        invoice.lastSentAt = new Date();
        invoice.lastSendError = result.sent ? '' : 'Meta API did not return a message_id.';
        await invoice.save();

        if (result.sent) sentCount += 1;
        else failedCount += 1;

        results.push({
          customerName: customer.name,
          status: invoice.whatsappSendStatus,
          messageId: result.messageId,
        });
      } catch (err) {
        failedCount += 1;
        const msg = err.metaError?.message || err.message;
        invoice.whatsappSendStatus = 'Failed';
        invoice.lastSentAt = new Date();
        invoice.lastSendError = msg;
        await invoice.save();
        results.push({ customerName: customer.name, status: 'Failed', error: msg });
      }
    }

    return res.json({
      message: `Selected batch complete: ${sentCount} sent, ${failedCount} failed, ${skippedCount} skipped.`,
      sentCount,
      failedCount,
      skippedCount,
      results,
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/invoices/send-all-unsent — bulk send WhatsApp bills for all unsent invoices in a month
router.post('/send-all-unsent', async (req, res, next) => {
  try {
    const now = new Date();
    const month = Number(req.body?.month || now.getUTCMonth() + 1);
    const year = Number(req.body?.year || now.getUTCFullYear());

    const billing = await computeMonthlyBilling(month, year, { persistInvoices: true });
    const settings = await RestaurantSettings.getSingleton();

    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const row of billing.report) {
      if (!row.invoiceId || row.whatsappSendStatus === 'Sent' || (row.totalAmount || 0) <= 0) {
        skippedCount += 1;
        continue;
      }

      const [invoice, customer] = await Promise.all([
        Invoice.findById(row.invoiceId),
        Customer.findById(row.customerId),
      ]);
      if (!invoice || !customer) continue;

      let cardFullPath = '';
      try {
        const { generateBillCardImage } = require('../../services/billCardGenerator');
        const card = await generateBillCardImage(invoice, customer, settings);
        invoice.billCardImageUrl = card.relativePath;
        if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;
        cardFullPath = card.fullPath;
      } catch (cardErr) {
        console.warn('[SendAllUnsent] Silent image gen failed:', cardErr.message);
      }

      try {
        const result = await sendMonthlyBill(customer, invoice, cardFullPath, {
          restaurantName: settings.restaurantName,
          upiId: settings.upiId,
          upiString: buildUpiIntentString({
            upiId: settings.upiId,
            restaurantName: settings.restaurantName,
            amount: invoice.totalAmount,
          }),
        });

        invoice.whatsappSendStatus = result.sent ? 'Sent' : 'Failed';
        invoice.lastSentAt = new Date();
        invoice.lastSendError = result.sent ? '' : 'Meta API did not return a message_id.';
        await invoice.save();

        if (result.sent) sentCount += 1;
        else failedCount += 1;
      } catch (err) {
        failedCount += 1;
        invoice.whatsappSendStatus = 'Failed';
        invoice.lastSentAt = new Date();
        invoice.lastSendError = err.metaError?.message || err.message;
        await invoice.save();
      }
    }

    return res.json({
      message: `Batch complete: ${sentCount} sent, ${failedCount} failed, ${skippedCount} skipped.`,
      sentCount,
      failedCount,
      skippedCount,
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/invoices/:id/pdf — generate & stream PDF invoice directly from memory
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

    const { generateInvoicePdfBuffer } = require('../utils/invoicePdf');
    const { buffer, fileName } = await generateInvoicePdfBuffer(invoice, customer);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
