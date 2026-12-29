const cron = require('node-cron');
const Customer = require('../src/models/Customer');
const Invoice = require('../src/models/Invoice');
const RestaurantSettings = require('../src/models/RestaurantSettings');
const { computeMonthlyBilling } = require('../src/routes/billingRoutes');
const { generateBillCardImage } = require('../services/billCardGenerator');
const { sendMonthlyBill } = require('../services/whatsappService');
const { buildUpiIntentString } = require('../src/utils/upiQr');

let activeCronTask = null;

function getISTDate(date = new Date()) {
  return new Date(date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}

function getISTParts(date = new Date()) {
  const istNow = getISTDate(date);
  return {
    year: istNow.getFullYear(),
    month: istNow.getMonth() + 1,
    day: istNow.getDate(),
  };
}

/**
 * Checks whether today is the last day of the month in Asia/Kolkata (IST)
 * by advancing the IST date by 1 day and checking if tomorrow's date is 1.
 * Accurately handles 28, 29 (leap years), 30, and 31-day months.
 */
function isLastDayOfMonthIST(date = new Date()) {
  const istNow = getISTDate(date);
  const tomorrow = new Date(istNow);
  tomorrow.setDate(istNow.getDate() + 1);
  return tomorrow.getDate() === 1;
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
 * Full month-end auto-billing flow:
 * 1) Calculates & persists invoices for all active customers
 * 2) Silently generates bill/QR PNG image for each invoice (never shown in UI)
 * 3) Directly invokes Meta WhatsApp Cloud API in the background
 * 4) Only marks 'Sent' when Meta returns a real message_id; otherwise logs 'Failed' with exact error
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

  const billingResult = await computeMonthlyBilling(targetMonth, targetYear, {
    persistInvoices: true,
  });

  const stats = {
    month: targetMonth,
    year: targetYear,
    totalInvoices: billingResult.report.length,
    cardsGenerated: 0,
    sentCount: 0,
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

      // Silently generate bill/QR PNG on backend for WhatsApp attachment
      let cardPath = '';
      try {
        const card = await generateBillCardImage(invoice, customer, settings);
        invoice.billCardImageUrl = card.relativePath;
        if (card.upiQrDataUrl) invoice.upiQrDataUrl = card.upiQrDataUrl;
        cardPath = card.fullPath;
        stats.cardsGenerated += 1;
      } catch (cardErr) {
        console.warn('[MonthlyBillingJob] Silent image gen failed:', cardErr.message);
      }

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

      const upiString = buildUpiIntentString({
        upiId: settings.upiId,
        restaurantName: settings.restaurantName,
        amount: invoice.totalAmount,
      });

      const waResult = await sendMonthlyBill(customer, invoice, cardPath, {
        restaurantName: settings.restaurantName,
        upiId: settings.upiId,
        upiString,
        lunchDelivered: row.lunchDelivered,
        dinnerDelivered: row.dinnerDelivered,
      });

      invoice.whatsappSendStatus = waResult.sent ? 'Sent' : 'Failed';
      invoice.lastSentAt = new Date();
      invoice.lastSendError = waResult.sent
        ? ''
        : 'Meta API did not return a message_id.';
      await invoice.save();

      if (waResult.sent) stats.sentCount += 1;
      else stats.failedCount += 1;

      stats.details.push({
        customerName: customer.name,
        invoiceId: invoice._id,
        to: waResult.to,
        status: invoice.whatsappSendStatus,
        mode: waResult.mode,
        messageId: waResult.messageId,
        metaResponse: waResult.metaResponse,
        imageUploadError: waResult.imageUploadError || null,
      });
    } catch (err) {
      stats.failedCount += 1;
      const errDetail = err.metaError || { message: err.message, code: err.code };
      await Invoice.findByIdAndUpdate(row.invoiceId, {
        whatsappSendStatus: 'Failed',
        lastSentAt: new Date(),
        lastSendError: errDetail.message,
      }).catch(() => {});

      stats.details.push({
        customerName: row.customerName,
        invoiceId: row.invoiceId,
        status: 'Failed',
        error: errDetail,
      });
    }
  }

  console.log(
    `[MonthlyBillingJob] Done: ${stats.cardsGenerated} images, ${stats.sentCount} sent, ${stats.failedCount} failed.`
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

  const now = new Date();
  const istNowDisplay = now.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  console.log(
    `[MonthlyBillingJob] Scheduled daily at ${normalized} IST (Asia/Kolkata) — triggers on actual last day of month.`
  );
  console.log(
    `[MonthlyBillingJob] Timezone check | Server UTC/raw: ${now.toISOString()} | Current IST: ${istNowDisplay}`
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
