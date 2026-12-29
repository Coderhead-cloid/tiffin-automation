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

function ensureBillCardsDir() {
  if (!fs.existsSync(BILL_CARDS_DIR)) {
    fs.mkdirSync(BILL_CARDS_DIR, { recursive: true });
  }
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(str, maxLen = 58) {
  const s = String(str ?? '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, maxLen - 3)}...`;
}

// Use "Rs." for guaranteed crisp rendering on Linux/Vercel SVG fonts (librsvg)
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
  const safeRestaurant = escapeXml(data.restaurantName || 'TiffinDesk Kitchen');
  const safeRestaurantAddr = escapeXml(truncateText(data.restaurantAddress, 62));
  const safeContact = escapeXml(data.contactNumber || '');
  const safeMonth = escapeXml(data.monthLabel);
  const safeInvoiceCode = escapeXml(data.invoiceCode);
  const safeIssueDate = escapeXml(data.issueDate);
  const safePaidDate = escapeXml(data.paidDate || '');
  const safeCustomer = escapeXml(truncateText(data.customerName || 'Customer', 32));
  const safePhone = escapeXml(data.whatsappNumber || '');
  const safeCustAddr = escapeXml(truncateText(data.customerAddress || '', 56));
  const safePlan = escapeXml(
    [data.planType, data.mealPreference].filter(Boolean).join(' • ')
  );
  const safeUpiId = escapeXml(data.upiId || 'Configure UPI ID in Settings');
  const safeSkippedDates = escapeXml(truncateText(data.skippedDatesText, 68));
  const safeExtrasSummary = escapeXml(truncateText(data.extrasSummaryText, 58));
  const mealBreakdown =
    data.lunchDelivered || data.dinnerDelivered
      ? ` (L: ${data.lunchDelivered}, D: ${data.dinnerDelivered})`
      : '';
  const initials = escapeXml((data.restaurantName || 'TD').trim().slice(0, 2).toUpperCase());

  const isPaid = Boolean(data.isPaid);
  const badgeFill = isPaid ? '#10b981' : '#f59e0b';
  const badgeText = isPaid ? 'PAID' : 'PENDING';

  const qrSection = isPaid
    ? `
      <rect x="52" y="838" width="696" height="196" rx="20" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="2" />
      <circle cx="400" cy="900" r="32" fill="#10b981" />
      <path d="M385 900 L396 911 L417 889" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <text x="400" y="962" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" fill="#065f46">Payment Received${safePaidDate ? ` (${safePaidDate})` : ''}</text>
      <text x="400" y="996" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#047857">Thank you for your payment of ${escapeXml(formatRs(data.totalAmount))}</text>
    `
    : data.qrDataUrl
    ? `
      <rect x="52" y="832" width="696" height="212" rx="20" fill="#fff7ed" stroke="#fed7aa" stroke-width="2" />
      <rect x="74" y="852" width="172" height="172" rx="14" fill="#ffffff" stroke="#fdba74" stroke-width="1.5" />
      <image href="${data.qrDataUrl}" x="84" y="862" width="152" height="152" />
      <text x="272" y="892" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" fill="#7c2d12">Scan to Pay Exact Amount</text>
      <text x="272" y="926" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#c2410c">${escapeXml(formatRs(data.totalAmount))}</text>
      <text x="272" y="954" font-family="Arial, Helvetica, sans-serif" font-size="15" fill="#57534e">UPI ID: ${safeUpiId}</text>

      <rect x="272" y="974" width="76" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      <text x="310" y="993" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#292524">GPay</text>

      <rect x="358" y="974" width="96" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      <text x="406" y="993" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#5b21b6">PhonePe</text>

      <rect x="464" y="974" width="80" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      <text x="504" y="993" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#0284c7">Paytm</text>

      <rect x="554" y="974" width="70" height="28" rx="14" fill="#ffffff" stroke="#e7e5e4" />
      <text x="589" y="993" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#047857">BHIM</text>
    `
    : `
      <rect x="52" y="838" width="696" height="196" rx="20" fill="#f5f5f4" stroke="#e7e5e4" stroke-width="2" />
      <text x="400" y="924" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#57534e">UPI QR Code Pending Setup</text>
      <text x="400" y="958" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="15" fill="#78716c">Add your UPI ID in Settings to embed a scannable payment QR</text>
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
  <text x="88" y="109" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#ffffff">${initials}</text>

  <!-- Restaurant Details -->
  <text x="138" y="88" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="800" fill="#ffffff">${safeRestaurant}</text>
  <text x="138" y="118" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#ffedd5">${safeRestaurantAddr || 'Monthly Tiffin Subscription Invoice'}</text>
  <text x="138" y="142" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#ffedd5">${safeContact ? `Phone: ${safeContact}` : ''}</text>

  <!-- Status Badge -->
  <rect x="614" y="58" width="128" height="36" rx="18" fill="${badgeFill}" />
  <text x="678" y="82" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="800" fill="#ffffff">${badgeText}</text>
  <text x="742" y="118" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#ffffff">${safeMonth}</text>
  <text x="742" y="140" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12" fill="#ffedd5">Issued: ${safeIssueDate}</text>

  <!-- Customer & Invoice Info -->
  <rect x="52" y="212" width="696" height="140" rx="16" fill="#f5f5f4" />
  <text x="76" y="242" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="#78716c" letter-spacing="1.2">BILLED TO</text>
  <text x="76" y="274" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="700" fill="#1c1917">${safeCustomer}</text>
  <text x="76" y="302" font-family="Arial, Helvetica, sans-serif" font-size="15" fill="#44403c">${safePhone}${safePlan ? `   |   ${safePlan}` : ''}</text>
  <text x="76" y="328" font-family="Arial, Helvetica, sans-serif" font-size="13.5" fill="#78716c">${safeCustAddr || 'Delivery address on file'}</text>

  <text x="724" y="242" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="#78716c" letter-spacing="1.2">INVOICE DETAILS</text>
  <text x="724" y="274" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="700" fill="#1c1917">#${safeInvoiceCode}</text>
  <text x="724" y="302" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#57534e">${safeMonth}</text>
  <text x="724" y="328" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="${isPaid ? '#047857' : '#b45309'}" font-weight="700">Status: ${badgeText}</text>

  <!-- Billing Breakdown Table -->
  <text x="52" y="392" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#78716c" letter-spacing="1.2">BILLING SUMMARY</text>

  <rect x="52" y="406" width="696" height="40" rx="10" fill="#292524" />
  <text x="76" y="431" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#ffffff">DESCRIPTION</text>
  <text x="490" y="431" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#ffffff">QTY</text>
  <text x="724" y="431" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#ffffff">AMOUNT</text>

  <!-- Row 1: Delivered Tiffins -->
  <text x="76" y="478" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="600" fill="#1c1917">Delivered Tiffins${escapeXml(mealBreakdown)}</text>
  <text x="76" y="499" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#78716c">Rate: ${escapeXml(formatRs(data.pricePerTiffin))} per tiffin</text>
  <text x="490" y="484" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#047857">${data.totalDelivered}</text>
  <text x="724" y="484" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#1c1917">${escapeXml(formatRs(data.tiffinCharges))}</text>
  <line x1="52" y1="514" x2="748" y2="514" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 2: Skipped / Leave Meals -->
  <text x="76" y="548" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="500" fill="#be123c">Skipped / Leave Meals (Excluded)</text>
  <text x="490" y="548" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#be123c">${data.totalSkipped}</text>
  <text x="724" y="548" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="600" fill="#78716c">Rs. 0.00</text>
  <line x1="52" y1="566" x2="748" y2="566" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 3: Extra Add-ons -->
  <text x="76" y="600" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="500" fill="#1c1917">Extra Add-on Items</text>
  <text x="76" y="620" font-family="Arial, Helvetica, sans-serif" font-size="12.5" fill="#78716c">${safeExtrasSummary}</text>
  <text x="490" y="606" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#78716c">-</text>
  <text x="724" y="606" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#c2410c">${escapeXml(formatRs(data.extraCharges))}</text>
  <line x1="52" y1="636" x2="748" y2="636" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Skipped Dates Callout -->
  <rect x="52" y="654" width="696" height="62" rx="12" fill="${data.totalSkipped > 0 ? '#fff1f2' : '#f5f5f4'}" stroke="${data.totalSkipped > 0 ? '#fecdd3' : '#e7e5e4'}" stroke-width="1" />
  <text x="74" y="679" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" fill="${data.totalSkipped > 0 ? '#9f1239' : '#57534e'}" letter-spacing="0.8">SKIPPED DATES (NOT CHARGED)</text>
  <text x="74" y="702" font-family="Arial, Helvetica, sans-serif" font-size="13.5" fill="${data.totalSkipped > 0 ? '#881337' : '#78716c'}">${safeSkippedDates}</text>

  <!-- Highlighted Total Payable Bar -->
  <rect x="52" y="736" width="696" height="74" rx="16" fill="#1c1917" />
  <text x="80" y="782" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="700" fill="#e7e5e4" letter-spacing="1">TOTAL PAYABLE</text>
  <text x="722" y="784" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="800" fill="#fb923c">${escapeXml(formatRs(data.totalAmount))}</text>

  <!-- Dynamic UPI QR Code Section -->
  ${qrSection}

  <!-- Footer -->
  <text x="400" y="1074" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#a8a29e">Generated by ${safeRestaurant}  •  Thank you for choosing us!</text>
</svg>`;
}

/**
 * Generates an 800x1120 branded PNG invoice image with complete live billing details
 * (restaurant info, customer info, Lunch/Dinner counts, skipped dates, extras, total, and exact-amount UPI QR).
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
