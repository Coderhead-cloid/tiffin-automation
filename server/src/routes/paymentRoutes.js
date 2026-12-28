const express = require('express');
const crypto = require('crypto');
const Invoice = require('../models/Invoice');
const Customer = require('../models/Customer');
const RestaurantSettings = require('../models/RestaurantSettings');
const { sendPaymentReceipt } = require('../../services/whatsappService');

const router = express.Router();

// POST /api/payments/webhook — Stubbed for Razorpay / Cashfree auto-verification
router.post('/webhook', async (req, res, next) => {
  try {
    const webhookSecret = process.env.PAYMENT_WEBHOOK_SECRET || '';
    const razorpaySig = req.headers['x-razorpay-signature'];
    const cashfreeSig = req.headers['x-webhook-signature'];

    // Optional HMAC signature verification when PAYMENT_WEBHOOK_SECRET is configured
    if (webhookSecret && razorpaySig) {
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(JSON.stringify(req.body))
        .digest('hex');
      if (expected !== razorpaySig) {
        return res.status(401).json({ message: 'Invalid webhook signature.' });
      }
    } else if (webhookSecret && cashfreeSig) {
      // Cashfree signature verification placeholder
      console.log('Cashfree webhook signature received (stub).');
    }

    // Support flexible payload shapes (direct stub test, Razorpay, Cashfree)
    const invoiceId =
      req.body?.invoiceId ||
      req.body?.payload?.payment?.entity?.notes?.invoiceId ||
      req.body?.data?.order?.order_tags?.invoiceId;

    const status = String(
      req.body?.status ||
        req.body?.event ||
        req.body?.payload?.payment?.entity?.status ||
        'paid'
    ).toLowerCase();

    if (!invoiceId) {
      return res.status(200).json({
        received: true,
        message: 'Webhook received (no invoiceId matched — stubbed handler).',
      });
    }

    const isPaidEvent = ['paid', 'captured', 'payment.captured', 'success', 'payment_success_webhook'].includes(
      status
    );

    if (!isPaidEvent) {
      return res.status(200).json({ received: true, status, updated: false });
    }

    const invoice = await Invoice.findById(invoiceId);
    if (!invoice) {
      return res.status(404).json({ message: `Invoice not found: ${invoiceId}` });
    }

    invoice.paymentStatus = 'Paid';
    invoice.paidAt = new Date();

    const customer = await Customer.findById(invoice.customerId);
    let whatsapp = null;
    if (customer) {
      const { generateInvoicePdf } = require('../utils/invoicePdf');
      const pdf = await generateInvoicePdf(invoice, customer);
      invoice.invoicePdfPath = pdf.relativePath;

      const settings = await RestaurantSettings.getSingleton();
      const baseUrl = (
        process.env.PUBLIC_SERVER_URL ||
        (process.env.VERCEL_PROJECT_PRODUCTION_URL
          ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
          : '') ||
        'http://localhost:5000'
      ).replace(/\/$/, '');
      const pdfUrl = `${baseUrl}/api/invoices/${invoice._id}/pdf`;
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
      invoicePdfPath: invoice.invoicePdfPath,
      whatsapp,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
