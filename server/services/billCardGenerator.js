const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const DailyLog = require('../src/models/DailyLog');
const { generateUpiQrDataUrl } = require('../src/utils/upiQr');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const BILL_CARDS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'bill-cards')
  : path.join(__dirname, '..', 'uploads', 'bill-cards');

const FONTS_DIR = path.join(__dirname, '..', 'assets', 'fonts');

let cachedFonts = null;

function loadFontFile(filePath) {
  const opentype = require('opentype.js');
  const buf = fs.readFileSync(filePath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return opentype.parse(arrayBuffer);
}

function getFonts() {
  if (cachedFonts) return cachedFonts;
  cachedFonts = {
    regular: loadFontFile(path.join(FONTS_DIR, 'Roboto-Regular.ttf')),
    bold: loadFontFile(path.join(FONTS_DIR, 'Roboto-Bold.ttf')),
  };
  return cachedFonts;
}

/**
 * Converts text into a pure SVG <path> element using bundled Roboto TTF fonts.
 * Guarantees crisp rendering on Vercel/Linux serverless containers with zero system fonts.
 */
function textPath(text, x, y, { size = 16, fill = '#1c1917', bold = false, align = 'left' } = {}) {
  const safe = String(text ?? '').trim();
  if (!safe) return '';

  const fonts = getFonts();
  const font = bold ? fonts.bold : fonts.regular;
  const width = font.getAdvanceWidth(safe, size);

  let startX = x;
  if (align === 'center') startX = x - width / 2;
  else if (align === 'right') startX = x - width;

  const pathObj = font.getPath(safe, startX, y, size);
  const d = pathObj.toPathData(2);
  return `<path d="${d}" fill="${fill}" />`;
}

function ensureBillCardsDir() {
  if (!fs.existsSync(BILL_CARDS_DIR)) {
    fs.mkdirSync(BILL_CARDS_DIR, { recursive: true });
  }
}

function truncateText(str, maxLen = 58) {
  const s = String(str ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 3)}...`;
}

function formatRs(value) {
  return `Rs. ${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDayMonth(dateVal) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(dateVal));
}

function formatFullDate(dateVal) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(dateVal));
}

async function computeLiveBillDetails(invoice, customer) {
  const fallbackRate = Number(customer?.pricePerTiffin) || 0;
  const fallbackDelivered = Number(invoice?.totalDelivered) || 0;
  const fallbackSkipped = Number(invoice?.totalSkipped) || 0;
  const fallbackExtras = Number(invoice?.extraCharges) || 0;

  if (!customer?._id || !mongoose.isValidObjectId(customer._id)) {
    const tiffinCharges = fallbackDelivered * fallbackRate;
    return {
      pricePerTiffin: fallbackRate,
      totalDelivered: fallbackDelivered,
      lunchDelivered: 0,
      dinnerDelivered: 0,
      totalSkipped: fallbackSkipped,
      skippedDatesText: fallbackSkipped > 0 ? `${fallbackSkipped} skipped meal(s) excluded` : 'None',
      extraCharges: fallbackExtras,
      extrasSummaryText: fallbackExtras > 0 ? `Add-ons: ${formatRs(fallbackExtras)}` : 'None',
      tiffinCharges,
      totalAmount: Number(invoice?.totalAmount ?? tiffinCharges + fallbackExtras),
    };
  }

  const monthStart = new Date(Date.UTC(invoice.year, invoice.month - 1, 1));
  const monthEnd = new Date(Date.UTC(invoice.year, invoice.month, 1));

  const logs = await DailyLog.find({
    customerId: customer._id,
    date: { $gte: monthStart, $lt: monthEnd },
  })
    .sort({ date: 1, mealType: 1 })
    .lean();

  let totalDelivered = 0;
  let lunchDelivered = 0;
  let dinnerDelivered = 0;
  let totalSkipped = 0;
  let extraCharges = 0;

  const skippedByDate = new Map();
  const extraParts = [];

  for (const log of logs) {
    const label = formatDayMonth(log.date);
    if (log.status === 'Delivered') {
      totalDelivered += 1;
      if (log.mealType === 'Lunch') lunchDelivered += 1;
      else if (log.mealType === 'Dinner') dinnerDelivered += 1;

      if (Array.isArray(log.extraItems)) {
        for (const item of log.extraItems) {
          const p = Number(item.price) || 0;
          extraCharges += p;
          extraParts.push(`${item.itemName} (Rs.${p})`);
        }
      }
    } else if (log.status === 'Skipped') {
      totalSkipped += 1;
      if (!skippedByDate.has(label)) skippedByDate.set(label, { lunch: false, dinner: false });
      const entry = skippedByDate.get(label);
      if (log.mealType === 'Lunch') entry.lunch = true;
      if (log.mealType === 'Dinner') entry.dinner = true;
    }
  }

  const skippedParts = [];
  for (const [dateLabel, s] of skippedByDate.entries()) {
    if (s.lunch && s.dinner) skippedParts.push(`${dateLabel} (Both)`);
    else if (s.lunch) skippedParts.push(`${dateLabel} (Lunch)`);
    else if (s.dinner) skippedParts.push(`${dateLabel} (Dinner)`);
  }

  const tiffinCharges = totalDelivered * fallbackRate;
  return {
    pricePerTiffin: fallbackRate,
    totalDelivered,
    lunchDelivered,
    dinnerDelivered,
    totalSkipped,
    skippedDatesText: skippedParts.length > 0 ? skippedParts.join(', ') : 'None',
    extraCharges,
    extrasSummaryText: extraParts.length > 0 ? extraParts.join(', ') : 'None',
    tiffinCharges,
    totalAmount: tiffinCharges + extraCharges,
  };
}

function buildBillCardSvg(data) {
  const restaurantName = truncateText(data.restaurantName || 'TiffinDesk Kitchen', 34);
  const restaurantAddr = truncateText(data.restaurantAddress || 'Monthly Tiffin Subscription Invoice', 58);
  const contactLine = data.contactNumber ? `Phone: ${data.contactNumber}` : '';
  const monthLabel = data.monthLabel;
  const invoiceCode = `#${data.invoiceCode}`;
  const issueDate = `Issued: ${data.issueDate}`;
  const paidSuffix = data.paidDate ? ` (${data.paidDate})` : '';
  const customerName = truncateText(data.customerName || 'Customer', 30);
  const phoneAndPlan = [data.whatsappNumber, data.planType, data.mealPreference]
    .filter(Boolean)
    .join('  |  ');
  const customerAddr = truncateText(data.customerAddress || 'Delivery address on file', 54);
  const upiId = truncateText(data.upiId || 'Configure UPI ID in Settings', 36);
  const skippedDates = truncateText(data.skippedDatesText || 'None', 70);
  const extrasSummary = truncateText(data.extrasSummaryText || 'None', 54);
  const mealBreakdown =
    data.lunchDelivered || data.dinnerDelivered
      ? ` (L: ${data.lunchDelivered}, D: ${data.dinnerDelivered})`
      : '';
  const initials = (data.restaurantName || 'TD').trim().slice(0, 2).toUpperCase();

  const isPaid = Boolean(data.isPaid);
  const badgeFill = isPaid ? '#10b981' : '#f59e0b';
  const badgeText = isPaid ? 'PAID' : 'PENDING';

  const qrSection = isPaid
    ? `
      <rect x="52" y="838" width="696" height="196" rx="20" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="2" />
      <circle cx="400" cy="900" r="32" fill="#10b981" />
      <path d="M385 900 L396 911 L417 889" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      ${textPath(`Payment Received${paidSuffix}`, 400, 966, { size: 24, bold: true, fill: '#065f46', align: 'center' })}
      ${textPath(`Thank you for your payment of ${formatRs(data.totalAmount)}`, 400, 1000, { size: 16, fill: '#047857', align: 'center' })}
    `
    : data.qrDataUrl
    ? `
      <rect x="52" y="832" width="696" height="212" rx="20" fill="#fff7ed" stroke="#fed7aa" stroke-width="2" />
      <rect x="74" y="852" width="172" height="172" rx="14" fill="#ffffff" stroke="#fdba74" stroke-width="1.5" />
      <image href="${data.qrDataUrl}" x="84" y="862" width="152" height="152" />
      ${textPath('Scan to Pay Exact Amount', 272, 892, { size: 22, bold: true, fill: '#7c2d12' })}
      ${textPath(formatRs(data.totalAmount), 272, 926, { size: 20, bold: true, fill: '#c2410c' })}
      ${textPath(`UPI ID: ${upiId}`, 272, 954, { size: 15, fill: '#57534e' })}

      <rect x="272" y="974" width="76" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      ${textPath('GPay', 310, 993, { size: 13, bold: true, fill: '#292524', align: 'center' })}

      <rect x="358" y="974" width="96" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      ${textPath('PhonePe', 406, 993, { size: 13, bold: true, fill: '#5b21b6', align: 'center' })}

      <rect x="464" y="974" width="80" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      ${textPath('Paytm', 504, 993, { size: 13, bold: true, fill: '#0284c7', align: 'center' })}

      <rect x="554" y="974" width="70" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      ${textPath('BHIM', 589, 993, { size: 13, bold: true, fill: '#047857', align: 'center' })}
    `
    : `
      <rect x="52" y="838" width="696" height="196" rx="20" fill="#f5f5f4" stroke="#e7e5e4" stroke-width="2" />
      ${textPath('UPI QR Code Pending Setup', 400, 924, { size: 20, bold: true, fill: '#57534e', align: 'center' })}
      ${textPath('Add your UPI ID in Settings to embed a scannable payment QR', 400, 958, { size: 15, fill: '#78716c', align: 'center' })}
    `;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="800" height="1120" viewBox="0 0 800 1120" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="headerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ea580c" />
      <stop offset="100%" stop-color="#c2410c" />
    </linearGradient>
  </defs>

  <!-- Outer background -->
  <rect width="800" height="1120" fill="#fafaf9" />

  <!-- Main Card -->
  <rect x="24" y="20" width="752" height="1080" rx="24" fill="#ffffff" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Branded Header -->
  <path d="M24 44 Q24 20 48 20 L752 20 Q776 20 776 44 L776 186 L24 186 Z" fill="url(#headerGrad)" />

  <!-- Logo Circle -->
  <circle cx="88" cy="100" r="32" fill="#ffffff" fill-opacity="0.2" stroke="#ffffff" stroke-opacity="0.4" stroke-width="2" />
  ${textPath(initials, 88, 108, { size: 22, bold: true, fill: '#ffffff', align: 'center' })}

  <!-- Restaurant Details -->
  ${textPath(restaurantName, 138, 88, { size: 26, bold: true, fill: '#ffffff' })}
  ${textPath(restaurantAddr, 138, 118, { size: 14, fill: '#ffedd5' })}
  ${textPath(contactLine, 138, 142, { size: 14, fill: '#ffedd5' })}

  <!-- Status Badge -->
  <rect x="614" y="58" width="128" height="36" rx="18" fill="${badgeFill}" />
  ${textPath(badgeText, 678, 81, { size: 15, bold: true, fill: '#ffffff', align: 'center' })}
  ${textPath(monthLabel, 742, 118, { size: 14, bold: true, fill: '#ffffff', align: 'right' })}
  ${textPath(issueDate, 742, 140, { size: 12, fill: '#ffedd5', align: 'right' })}

  <!-- Customer & Invoice Info -->
  <rect x="52" y="212" width="696" height="140" rx="16" fill="#f5f5f4" />
  ${textPath('BILLED TO', 76, 242, { size: 12, bold: true, fill: '#78716c' })}
  ${textPath(customerName, 76, 274, { size: 24, bold: true, fill: '#1c1917' })}
  ${textPath(phoneAndPlan, 76, 302, { size: 14.5, fill: '#44403c' })}
  ${textPath(customerAddr, 76, 328, { size: 13.5, fill: '#78716c' })}

  ${textPath('INVOICE DETAILS', 724, 242, { size: 12, bold: true, fill: '#78716c', align: 'right' })}
  ${textPath(invoiceCode, 724, 274, { size: 19, bold: true, fill: '#1c1917', align: 'right' })}
  ${textPath(monthLabel, 724, 302, { size: 14, fill: '#57534e', align: 'right' })}
  ${textPath(`Status: ${badgeText}`, 724, 328, { size: 13, bold: true, fill: isPaid ? '#047857' : '#b45309', align: 'right' })}

  <!-- Billing Breakdown Table -->
  ${textPath('BILLING SUMMARY', 52, 392, { size: 13, bold: true, fill: '#78716c' })}

  <rect x="52" y="406" width="696" height="40" rx="10" fill="#292524" />
  ${textPath('DESCRIPTION', 76, 431, { size: 13, bold: true, fill: '#ffffff' })}
  ${textPath('QTY', 490, 431, { size: 13, bold: true, fill: '#ffffff', align: 'right' })}
  ${textPath('AMOUNT', 724, 431, { size: 13, bold: true, fill: '#ffffff', align: 'right' })}

  <!-- Row 1: Delivered Tiffins -->
  ${textPath(`Delivered Tiffins${mealBreakdown}`, 76, 478, { size: 17, bold: true, fill: '#1c1917' })}
  ${textPath(`Rate: ${formatRs(data.pricePerTiffin)} per tiffin`, 76, 499, { size: 13, fill: '#78716c' })}
  ${textPath(String(data.totalDelivered), 490, 484, { size: 18, bold: true, fill: '#047857', align: 'right' })}
  ${textPath(formatRs(data.tiffinCharges), 724, 484, { size: 18, bold: true, fill: '#1c1917', align: 'right' })}
  <line x1="52" y1="514" x2="748" y2="514" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 2: Skipped / Leave Meals -->
  ${textPath('Skipped / Leave Meals (Excluded)', 76, 548, { size: 17, fill: '#be123c' })}
  ${textPath(String(data.totalSkipped), 490, 548, { size: 18, bold: true, fill: '#be123c', align: 'right' })}
  ${textPath('Rs. 0.00', 724, 548, { size: 17, bold: true, fill: '#78716c', align: 'right' })}
  <line x1="52" y1="566" x2="748" y2="566" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 3: Extra Add-ons -->
  ${textPath('Extra Add-on Items', 76, 600, { size: 17, fill: '#1c1917' })}
  ${textPath(extrasSummary, 76, 620, { size: 12.5, fill: '#78716c' })}
  ${textPath('-', 490, 606, { size: 16, fill: '#78716c', align: 'right' })}
  ${textPath(formatRs(data.extraCharges), 724, 606, { size: 18, bold: true, fill: '#c2410c', align: 'right' })}
  <line x1="52" y1="636" x2="748" y2="636" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Skipped Dates Callout -->
  <rect x="52" y="654" width="696" height="62" rx="12" fill="${data.totalSkipped > 0 ? '#fff1f2' : '#f5f5f4'}" stroke="${data.totalSkipped > 0 ? '#fecdd3' : '#e7e5e4'}" stroke-width="1" />
  ${textPath('SKIPPED DATES (NOT CHARGED)', 74, 679, { size: 12, bold: true, fill: data.totalSkipped > 0 ? '#9f1239' : '#57534e' })}
  ${textPath(skippedDates, 74, 702, { size: 13.5, fill: data.totalSkipped > 0 ? '#881337' : '#78716c' })}

  <!-- Highlighted Total Payable Bar -->
  <rect x="52" y="736" width="696" height="74" rx="16" fill="#1c1917" />
  ${textPath('TOTAL PAYABLE', 80, 781, { size: 19, bold: true, fill: '#e7e5e4' })}
  ${textPath(formatRs(data.totalAmount), 722, 783, { size: 28, bold: true, fill: '#fb923c', align: 'right' })}

  <!-- Dynamic UPI QR Code Section -->
  ${qrSection}

  <!-- Footer -->
  ${textPath(`Generated by ${restaurantName}  •  Thank you for choosing us!`, 400, 1074, { size: 13, fill: '#a8a29e', align: 'center' })}
</svg>`;
}

/**
 * Generates an 800x1120 branded PNG invoice image with complete live billing details
 * and vector-path typography (works identically on Vercel/Linux with zero system fonts).
 */
async function generateBillCardImage(invoice, customer, settings = {}) {
  ensureBillCardsDir();

  const live = await computeLiveBillDetails(invoice, customer);
  const restaurantName = settings.restaurantName || 'TiffinDesk Kitchen';
  const restaurantAddress = settings.address || '';
  const contactNumber = settings.contactNumber || '';
  const upiId = settings.upiId || '';
  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;
  const isPaid = invoice.paymentStatus === 'Paid';

  let qrDataUrl = '';
  let upiString = '';

  if (!isPaid && upiId && live.totalAmount > 0) {
    const qrResult = await generateUpiQrDataUrl({
      upiId,
      restaurantName,
      amount: live.totalAmount,
    });
    qrDataUrl = qrResult.dataUrl;
    upiString = qrResult.upiString;
  }

  const svg = buildBillCardSvg({
    restaurantName,
    restaurantAddress,
    contactNumber,
    monthLabel,
    issueDate: formatFullDate(new Date()),
    paidDate: isPaid && invoice.paidAt ? formatFullDate(invoice.paidAt) : '',
    invoiceCode: String(invoice._id).slice(-8).toUpperCase(),
    customerName: customer.name,
    whatsappNumber: customer.whatsappNumber,
    customerAddress: customer.address,
    planType: customer.planType,
    mealPreference: customer.mealPreference,
    pricePerTiffin: live.pricePerTiffin,
    totalDelivered: live.totalDelivered,
    lunchDelivered: live.lunchDelivered,
    dinnerDelivered: live.dinnerDelivered,
    totalSkipped: live.totalSkipped,
    skippedDatesText: live.skippedDatesText,
    extraCharges: live.extraCharges,
    extrasSummaryText: live.extrasSummaryText,
    tiffinCharges: live.tiffinCharges,
    totalAmount: live.totalAmount,
    upiId,
    qrDataUrl,
    isPaid,
  });

  const safeName = String(customer.name || 'customer')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const fileName = `bill-card-${safeName}-${invoice.year}-${String(invoice.month).padStart(2, '0')}-${invoice._id}.png`;
  const fullPath = path.join(BILL_CARDS_DIR, fileName);

  const sharp = require('sharp');
  await sharp(Buffer.from(svg))
    .resize(800, 1120)
    .png({ compressionLevel: 8 })
    .toFile(fullPath);

  const relativePath = `uploads/bill-cards/${fileName}`;
  return {
    fullPath,
    relativePath,
    fileName,
    upiQrDataUrl: qrDataUrl,
    upiString,
    totals: live,
  };
}

module.exports = { generateBillCardImage, BILL_CARDS_DIR };
