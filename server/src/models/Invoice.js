const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema(
  {
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'Customer reference is required'],
    },
    month: {
      type: Number,
      required: [true, 'Billing month is required'],
      min: 1,
      max: 12,
    },
    year: {
      type: Number,
      required: [true, 'Billing year is required'],
      min: 2020,
      max: 2100,
    },
    totalDelivered: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    totalSkipped: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    extraCharges: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    upiQrDataUrl: {
      type: String,
      default: '',
    },
    billCardImageUrl: {
      type: String,
      default: '',
    },
    whatsappSendStatus: {
      type: String,
      enum: ['Not Sent', 'Sent', 'Failed'],
      default: 'Not Sent',
    },
    lastSentAt: {
      type: Date,
      default: null,
    },
    lastSendError: {
      type: String,
      default: '',
    },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Paid'],
      default: 'Pending',
    },
    paidAt: {
      type: Date,
      default: null,
    },
    invoicePdfPath: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

invoiceSchema.index({ customerId: 1, month: 1, year: 1 }, { unique: true });
invoiceSchema.index({ year: -1, month: -1, paymentStatus: 1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
