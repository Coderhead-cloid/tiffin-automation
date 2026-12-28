const fs = require('fs');
const path = require('path');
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

function formatINR(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function buildBillCardSvg({
  restaurantName,
  contactNumber,
  monthLabel,
  invoiceCode,
  customerName,
  whatsappNumber,
  planType,
  totalDelivered,
  totalSkipped,
  pricePerTiffin,
  tiffinCharges,
  extraCharges,
  totalAmount,
  upiId,
  qrDataUrl,
  isPaid,
}) {
  const safeRestaurant = escapeXml(restaurantName || 'TiffinDesk Kitchen');
  const safeContact = escapeXml(contactNumber || '');
  const safeMonth = escapeXml(monthLabel);
  const safeInvoiceCode = escapeXml(invoiceCode);
  const safeCustomer = escapeXml(customerName || 'Customer');
  const safePhone = escapeXml(whatsappNumber || '');
  const safePlan = escapeXml(planType || '');
  const safeUpiId = escapeXml(upiId || 'Configure UPI ID in Settings');
  const initials = escapeXml((restaurantName || 'TD').trim().slice(0, 2).toUpperCase());

  const badgeFill = isPaid ? '#10b981' : '#f59e0b';
  const badgeText = isPaid ? 'PAID' : 'PENDING';

  const qrSection = isPaid
    ? `
      <rect x="64" y="752" width="672" height="232" rx="22" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="2" />
      <circle cx="400" cy="832" r="38" fill="#10b981" />
      <path d="M382 832 L395 845 L420 818" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <text x="400" y="906" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="700" fill="#065f46">Payment Received</text>
      <text x="400" y="942" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="18" fill="#047857">Thank you for your payment of ${escapeXml(formatINR(totalAmount))}</text>
    `
    : qrDataUrl
    ? `
      <rect x="64" y="742" width="672" height="260" rx="22" fill="#fff7ed" stroke="#fed7aa" stroke-width="2" />
      <rect x="88" y="766" width="212" height="212" rx="16" fill="#ffffff" stroke="#fdba74" stroke-width="1.5" />
      <image href="${qrDataUrl}" x="100" y="778" width="188" height="188" />
      <text x="330" y="814" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="700" fill="#7c2d12">Scan to Pay Exact Amount</text>
      <text x="330" y="852" font-family="Arial, Helvetica, sans-serif" font-size="18" fill="#9a3412">Amount: ${escapeXml(formatINR(totalAmount))}</text>
      <text x="330" y="882" font-family="Arial, Helvetica, sans-serif" font-size="17" fill="#57534e">UPI ID: ${safeUpiId}</text>

      <rect x="330" y="910" width="84" height="32" rx="16" fill="#ffffff" stroke="#e7e5e4" />
      <text x="372" y="931" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#292524">GPay</text>

      <rect x="424" y="910" width="104" height="32" rx="16" fill="#ffffff" stroke="#e7e5e4" />
      <text x="476" y="931" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#5b21b6">PhonePe</text>

      <rect x="538" y="910" width="88" height="32" rx="16" fill="#ffffff" stroke="#e7e5e4" />
      <text x="582" y="931" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#0284c7">Paytm</text>

      <rect x="636" y="910" width="76" height="32" rx="16" fill="#ffffff" stroke="#e7e5e4" />
      <text x="674" y="931" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#047857">BHIM</text>
    `
    : `
      <rect x="64" y="752" width="672" height="210" rx="22" fill="#f5f5f4" stroke="#e7e5e4" stroke-width="2" />
      <text x="400" y="844" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" fill="#57534e">UPI QR Code Pending Setup</text>
      <text x="400" y="882" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#78716c">Add your UPI ID in Settings to embed a scannable payment QR</text>
    `;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="800" height="1100" viewBox="0 0 800 1100" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="headerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ea580c" />
      <stop offset="100%" stop-color="#c2410c" />
    </linearGradient>
    <filter id="cardShadow" x="-5%" y="-5%" width="110%" height="110%">
      <feDropShadow dx="0" dy="8" stdDeviation="16" flood-color="#1c1917" flood-opacity="0.08" />
    </filter>
  </defs>

  <!-- Outer background -->
  <rect width="800" height="1100" fill="#fafaf9" />

  <!-- Main Card -->
  <rect x="28" y="24" width="744" height="1052" rx="28" fill="#ffffff" filter="url(#cardShadow)" stroke="#e7e5e4" stroke-width="1" />

  <!-- Branded Header -->
  <path d="M28 52 Q28 24 56 24 L744 24 Q772 24 772 52 L772 196 L28 196 Z" fill="url(#headerGrad)" />

  <!-- Logo Circle -->
  <circle cx="96" cy="108" r="34" fill="#ffffff" fill-opacity="0.18" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2" />
  <text x="96" y="118" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="800" fill="#ffffff">${initials}</text>

  <!-- Restaurant Name & Contact -->
  <text x="150" y="102" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="800" fill="#ffffff">${safeRestaurant}</text>
  <text x="150" y="136" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#ffedd5">${safeContact ? `Contact: ${safeContact}` : 'Monthly Tiffin Subscription Bill'}</text>

  <!-- Status Badge -->
  <rect x="606" y="70" width="130" height="40" rx="20" fill="${badgeFill}" />
  <text x="671" y="96" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="800" fill="#ffffff">${badgeText}</text>
  <text x="736" y="136" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="600" fill="#ffedd5">${safeMonth}</text>

  <!-- Customer & Invoice Meta -->
  <rect x="64" y="226" width="672" height="114" rx="18" fill="#f5f5f4" />
  <text x="90" y="258" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#78716c" letter-spacing="1.2">BILLED TO</text>
  <text x="90" y="294" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="700" fill="#1c1917">${safeCustomer}</text>
  <text x="90" y="322" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#57534e">${safePhone}${safePlan ? `  •  ${safePlan} Plan` : ''}</text>

  <text x="710" y="258" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#78716c" letter-spacing="1.2">INVOICE ID</text>
  <text x="710" y="292" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#44403c">#${safeInvoiceCode}</text>
  <text x="710" y="322" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="15" fill="#78716c">${safeMonth}</text>

  <!-- Breakdown Table Header -->
  <text x="64" y="384" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#78716c" letter-spacing="1.2">BILLING BREAKDOWN</text>

  <rect x="64" y="400" width="672" height="44" rx="10" fill="#f5f5f4" />
  <text x="90" y="428" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#57534e">DESCRIPTION</text>
  <text x="710" y="428" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="#57534e">VALUE</text>

  <!-- Row 1: Total Delivered Tiffins -->
  <text x="90" y="482" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="600" fill="#1c1917">Total Delivered Tiffins</text>
  <text x="710" y="482" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#047857">${totalDelivered}</text>
  <line x1="64" y1="502" x2="736" y2="502" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 2: Skipped / Leave Days -->
  <text x="90" y="540" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="500" fill="#57534e">Skipped / Leave Days (excluded)</text>
  <text x="710" y="540" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#be123c">${totalSkipped}</text>
  <line x1="64" y1="560" x2="736" y2="560" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 3: Rate per Tiffin -->
  <text x="90" y="598" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="500" fill="#57534e">Rate per Tiffin</text>
  <text x="710" y="598" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="600" fill="#1c1917">${escapeXml(formatINR(pricePerTiffin))}  (Subtotal: ${escapeXml(formatINR(tiffinCharges))})</text>
  <line x1="64" y1="618" x2="736" y2="618" stroke="#e7e5e4" stroke-width="1.5" />

  <!-- Row 4: Extra Add-ons Total -->
  <text x="90" y="656" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="500" fill="#57534e">Extra Add-ons Total</text>
  <text x="710" y="656" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="700" fill="#c2410c">${escapeXml(formatINR(extraCharges))}</text>

  <!-- Highlighted Total Payable Bar -->
  <rect x="64" y="676" width="672" height="52" rx="14" fill="#1c1917" />
  <text x="90" y="709" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#e7e5e4" letter-spacing="0.8">TOTAL PAYABLE</text>
  <text x="710" y="711" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="800" fill="#fb923c">${escapeXml(formatINR(totalAmount))}</text>

  <!-- Dynamic UPI QR Code Section -->
  ${qrSection}

  <!-- Footer -->
  <text x="400" y="1044" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" fill="#a8a29e">Generated by ${safeRestaurant}  •  Thank you for subscribing!</text>
</svg>`;
}

/**
 * Generates an 800x1100 branded PNG Bill Card with embedded exact-amount UPI QR code.
 * Saves to /server/uploads/bill-cards/ and returns { fullPath, relativePath, fileName, upiQrDataUrl, upiString }.
 */
async function generateBillCardImage(invoice, customer, settings = {}) {
  ensureBillCardsDir();

  const restaurantName = settings.restaurantName || 'TiffinDesk Kitchen';
  const contactNumber = settings.contactNumber || '';
  const upiId = settings.upiId || '';
  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;
  const isPaid = invoice.paymentStatus === 'Paid';
  const pricePerTiffin = Number(customer.pricePerTiffin) || 0;
  const totalDelivered = Number(invoice.totalDelivered) || 0;
  const totalSkipped = Number(invoice.totalSkipped) || 0;
  const extraCharges = Number(invoice.extraCharges) || 0;
  const tiffinCharges = totalDelivered * pricePerTiffin;
  const totalAmount = Number(invoice.totalAmount ?? tiffinCharges + extraCharges);

  let qrDataUrl = invoice.upiQrDataUrl || '';
  let upiString = '';

  if (!isPaid && upiId && totalAmount > 0) {
    const qrResult = await generateUpiQrDataUrl({
      upiId,
      restaurantName,
      amount: totalAmount,
    });
    qrDataUrl = qrResult.dataUrl;
    upiString = qrResult.upiString;
  }

  const svg = buildBillCardSvg({
    restaurantName,
    contactNumber,
    monthLabel,
    invoiceCode: String(invoice._id).slice(-8).toUpperCase(),
    customerName: customer.name,
    whatsappNumber: customer.whatsappNumber,
    planType: customer.planType,
    totalDelivered,
    totalSkipped,
    pricePerTiffin,
    tiffinCharges,
    extraCharges,
    totalAmount,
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
    .resize(800, 1100)
    .png({ compressionLevel: 8 })
    .toFile(fullPath);

  const relativePath = `uploads/bill-cards/${fileName}`;
  return {
    fullPath,
    relativePath,
    fileName,
    upiQrDataUrl: qrDataUrl,
    upiString,
  };
}

module.exports = { generateBillCardImage, BILL_CARDS_DIR };
