const express = require('express');
const crypto = require('crypto');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const RestaurantSettings = require('../models/RestaurantSettings');
const { sendPaymentReceipt } = require('../../services/whatsappService');
const { signReceiptUrl } = require('../utils/signedPdfToken');

const router = express.Router();

function safeHexEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(provided.trim(), 'utf8');
  const b = Buffer.from(expected.trim(), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

// POST /api/payments/webhook — fail-closed Razorpay webhook handler
router.post('/webhook', async (req, res, next) => {
  try {
    const webhookSecret = (process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      return res.status(503).json({
        message: 'Payment webhook secret is not configured.',
      });
    }

    // Reject unimplemented Cashfree webhook signatures until real verification is added
    if (req.headers['x-webhook-signature'] && !req.headers['x-razorpay-signature']) {
      return res.status(501).json({
        message: 'Cashfree webhook verification is not implemented yet.',
      });
    }

    const razorpaySig = req.headers['x-razorpay-signature'];
    if (!razorpaySig || typeof razorpaySig !== 'string') {
      return res.status(401).json({ message: 'Missing webhook signature header.' });
    }

    const rawBody = req.rawBody;
    if (!rawBody || !Buffer.isBuffer(rawBody)) {
      return res.status(400).json({ message: 'Missing raw request body for signature verification.' });
    }

    const expectedSig = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!safeHexEqual(razorpaySig, expectedSig)) {
      return res.status(401).json({ message: 'Invalid webhook signature.' });
    }

    const invoiceId = req.body?.payload?.payment?.entity?.notes?.invoiceId || req.body?.invoiceId;
    const status = String(
      req.body?.event || req.body?.payload?.payment?.entity?.status || req.body?.status || ''
    ).toLowerCase();

    if (!invoiceId || typeof invoiceId !== 'string') {
      return res.status(200).json({ received: true, updated: false });
    }

    const isPaidEvent = ['paid', 'captured', 'payment.captured', 'order.paid'].includes(status);
    if (!isPaidEvent) {
      return res.status(200).json({ received: true, status, updated: false });
    }

    const invoice = await Invoice.findById(invoiceId);
    if (!invoice) {
      return res.status(404).json({ message: 'Invoice not found.' });
    }

    invoice.paymentStatus = 'Paid';
    invoice.paidAt = new Date();

    const customer = await Customer.findById(invoice.customerId);
    let whatsapp = null;
    if (customer) {
      try {
        const { generateInvoicePdf } = require('../utils/invoicePdf');
        const pdf = await generateInvoicePdf(invoice, customer);
        invoice.invoicePdfPath = pdf.relativePath;
      } catch (pdfErr) {
        console.error('Webhook PDF generation warning:', pdfErr.message);
      }

      const settings = await RestaurantSettings.getSingleton();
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
        whatsapp = await sendPaymentReceipt(customer, invoice, pdfUrl, {
          restaurantName: settings.restaurantName,
        });
      } catch (waErr) {
        whatsapp = { sent: false, error: waErr.message };
      }
    }

    await invoice.save();

    return res.status(200).json({
      received: true,
      updated: true,
      invoiceId: invoice._id,
      paymentStatus: invoice.paymentStatus,
      paidAt: invoice.paidAt,
      whatsapp,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
