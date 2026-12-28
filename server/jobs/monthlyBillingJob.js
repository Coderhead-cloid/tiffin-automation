const cron = require('node-cron');
const Customer = require('../src/models/Customer');
const Invoice = require('../src/models/Invoice');
const RestaurantSettings = require('../src/models/RestaurantSettings');
const { computeMonthlyBilling } = require('../src/routes/billingRoutes');
const { generateBillCardImage } = require('../services/billCardGenerator');
const { sendMonthlyBill } = require('../services/whatsappService');

let activeCronTask = null;

/**
 * Returns IST year/month/day parts for any JS Date.
 */
function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const [year, month, day] = formatter.format(date).split('-').map(Number);
  return { year, month, day };
}

/**
 * Checks whether the given Date is the actual last day of its month in IST.
 * Handles 28, 29 (leap years), 30, and 31-day months accurately.
 */
function isLastDayOfMonthIST(date = new Date()) {
  const { year, month, day } = getISTParts(date);
  // Day 0 of next month gives the last day of the current month
  const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day === lastDayOfMonth;
}

function parseSendTime(timeStr = '20:00') {
  const match = String(timeStr || '').match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return { hour: 20, minute: 0, normalized: '20:00' };
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
    normalized: `${match[1]}:${match[2]}`,
  };
}

/**
 * Runs the full month-end auto-billing flow:
 * 1) Calculates & saves/updates invoices for all active customers
 * 2) Generates branded 800x1100 Bill Card PNG with embedded UPI QR code
 * 3) Sends each Bill Card via WhatsApp (real or simulated fallback)
 * 4) Logs whatsappSendStatus, lastSentAt, and lastSendError on each Invoice
 */
async function runMonthlyBillingJob({ month, year, force = false } = {}) {
  const settings = await RestaurantSettings.getSingleton();

  if (!force) {
    if (!isLastDayOfMonthIST(new Date())) {
      return { skipped: true, reason: 'Today is not the last day of the month (IST).' };
    }
    if (!settings.autoSendWhatsappEnabled) {
      return { skipped: true, reason: 'Auto-send WhatsApp toggle is turned OFF in Settings.' };
    }
  }

  const ist = getISTParts(new Date());
  const targetMonth = month || ist.month;
  const targetYear = year || ist.year;

  console.log(
    `[MonthlyBillingJob] Starting month-end billing for ${targetMonth}/${targetYear} (force=${force})...`
  );

  // Step 1: Calculate & persist invoices for all active customers
  const billingResult = await computeMonthlyBilling(targetMonth, targetYear, {
    persistInvoices: true,
  });

  const stats = {
    month: targetMonth,
    year: targetYear,
    totalInvoices: billingResult.report.length,
    cardsGenerated: 0,
    sentCount: 0,
    simulatedCount: 0,
    failedCount: 0,
    skippedZeroAmount: 0,
    details: [],
  };

  for (const row of billingResult.report) {
    if (!row.invoiceId) continue;

    try {
      const [invoice, customer] = await Promise.all([
        Invoice.findById(row.invoiceId),
        Customer.findById(row.customerId),
      ]);
      if (!invoice || !customer) continue;

      // Step 2: Generate Bill Card PNG with dynamic UPI QR
      const card = await generateBillCardImage(invoice, customer, settings);
      invoice.billCardImageUrl = card.relativePath;
      if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;
      stats.cardsGenerated += 1;

      if ((invoice.totalAmount || 0) <= 0) {
        await invoice.save();
        stats.skippedZeroAmount += 1;
        stats.details.push({
          customerName: customer.name,
          status: 'Not Sent',
          reason: 'Zero payable amount',
        });
        continue;
      }

      // Step 3: Send Bill Card PNG on WhatsApp
      const waResult = await sendMonthlyBill(customer, invoice, card.relativePath, {
        restaurantName: settings.restaurantName,
      });

      // Step 4: Log send status & timestamp on Invoice
      invoice.whatsappSendStatus = 'Sent';
      invoice.lastSentAt = new Date();
      invoice.lastSendError = waResult.simulated
        ? 'Simulated (WHATSAPP_TOKEN not configured)'
        : '';
      await invoice.save();

      if (waResult.simulated) stats.simulatedCount += 1;
      else stats.sentCount += 1;

      stats.details.push({
        customerName: customer.name,
        invoiceId: invoice._id,
        status: 'Sent',
        mode: waResult.mode,
      });
    } catch (err) {
      stats.failedCount += 1;
      await Invoice.findByIdAndUpdate(row.invoiceId, {
        whatsappSendStatus: 'Failed',
        lastSentAt: new Date(),
        lastSendError: err.message,
      }).catch(() => {});

      stats.details.push({
        customerName: row.customerName,
        invoiceId: row.invoiceId,
        status: 'Failed',
        error: err.message,
      });
    }
  }

  console.log(
    `[MonthlyBillingJob] Done: ${stats.cardsGenerated} cards, ${stats.sentCount} sent, ${stats.simulatedCount} simulated, ${stats.failedCount} failed.`
  );

  return { skipped: false, ...stats };
}

async function startMonthlyBillingCron() {
  if (activeCronTask) {
    activeCronTask.stop();
    activeCronTask = null;
  }

  let sendTime = '20:00';
  try {
    const settings = await RestaurantSettings.getSingleton();
    sendTime = settings.autoSendTime || '20:00';
  } catch {
    sendTime = '20:00';
  }

  const { hour, minute, normalized } = parseSendTime(sendTime);
  const expression = `${minute} ${hour} * * *`;

  activeCronTask = cron.schedule(
    expression,
    () => {
      runMonthlyBillingJob({ force: false }).catch((err) => {
        console.error('[MonthlyBillingJob] Scheduled run error:', err.message);
      });
    },
    {
      scheduled: true,
      timezone: 'Asia/Kolkata',
    }
  );

  console.log(
    `[MonthlyBillingJob] Scheduled daily at ${normalized} IST (triggers on actual last day of month).`
  );
  return activeCronTask;
}

module.exports = {
  startMonthlyBillingCron,
  rescheduleMonthlyBillingCron: startMonthlyBillingCron,
  runMonthlyBillingJob,
  isLastDayOfMonthIST,
  getISTParts,
};
