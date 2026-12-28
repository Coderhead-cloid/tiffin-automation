const Customer = require('../models/Customer');
const DailyLog = require('../models/DailyLog');
const Invoice = require('../models/Invoice');

/**
 * Recalculates and updates a customer's monthly Invoice document immediately
 * whenever a DailyLog is toggled (e.g. Delivered <-> Skipped <-> Pending) or extras change.
 * Always preserves existing paymentStatus / paidAt.
 */
async function syncCustomerInvoiceForDate(customerId, dateValue) {
  if (!customerId || !dateValue) return null;

  const d = new Date(dateValue);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 1));

  const [customer, monthLogs, existingInvoice] = await Promise.all([
    Customer.findById(customerId).select('pricePerTiffin').lean(),
    DailyLog.find({
      customerId,
      date: { $gte: monthStart, $lt: monthEnd },
    })
      .select('status extraItems')
      .lean(),
    Invoice.findOne({ customerId, month, year }),
  ]);

  if (!customer) return null;

  let totalDelivered = 0;
  let totalSkipped = 0;
  let extraCharges = 0;

  for (const log of monthLogs) {
    if (log.status === 'Delivered') {
      totalDelivered += 1;
      if (Array.isArray(log.extraItems)) {
        extraCharges += log.extraItems.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
      }
    } else if (log.status === 'Skipped') {
      totalSkipped += 1;
    }
  }

  const rate = Number(customer.pricePerTiffin) || 0;
  const totalAmount = totalDelivered * rate + extraCharges;

  if (existingInvoice) {
    existingInvoice.totalDelivered = totalDelivered;
    existingInvoice.totalSkipped = totalSkipped;
    existingInvoice.extraCharges = extraCharges;
    existingInvoice.totalAmount = totalAmount;
    await existingInvoice.save();
    return existingInvoice;
  }

  // Create the invoice record right away so Overview & Billing stay instantly in sync
  return Invoice.create({
    customerId,
    month,
    year,
    totalDelivered,
    totalSkipped,
    extraCharges,
    totalAmount,
    paymentStatus: 'Pending',
  });
}

module.exports = { syncCustomerInvoiceForDate };
