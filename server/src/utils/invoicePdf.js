const fs = require('fs');
const path = require('path');
const DailyLog = require('../models/DailyLog');
const RestaurantSettings = require('../models/RestaurantSettings');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const INVOICES_DIR = process.env.VERCEL
  ? path.join('/tmp', 'invoices')
  : path.join(__dirname, '..', '..', 'invoices');

function ensureInvoicesDir() {
  if (!fs.existsSync(INVOICES_DIR)) {
    fs.mkdirSync(INVOICES_DIR, { recursive: true });
  }
}

function formatINR(value) {
  return `Rs. ${(Number(value) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function prepareInvoiceContext(invoice, customer) {
  const settings = await RestaurantSettings.getSingleton();
  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;

  const monthStart = new Date(Date.UTC(invoice.year, invoice.month - 1, 1));
  const monthEnd = new Date(Date.UTC(invoice.year, invoice.month, 1));

  const deliveredLogs = await DailyLog.find({
    customerId: customer._id,
    date: { $gte: monthStart, $lt: monthEnd },
    status: 'Delivered',
    'extraItems.0': { $exists: true },
  })
    .sort({ date: 1 })
    .lean();

  const extraLines = [];
  for (const log of deliveredLogs) {
    const dayStr = new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(log.date));
    for (const item of log.extraItems || []) {
      extraLines.push({
        label: `${item.itemName} (${dayStr} • ${log.mealType})`,
        price: Number(item.price) || 0,
      });
    }
  }

  const safeName = String(customer.name || 'customer')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const fileName = `invoice-${safeName}-${invoice.year}-${String(invoice.month).padStart(2, '0')}-${invoice._id}.pdf`;

  return { settings, monthLabel, extraLines, fileName };
}

function renderInvoiceDoc(doc, invoice, customer, { settings, monthLabel, extraLines }) {
  // Header bar
  doc.rect(0, 0, doc.page.width, 108).fill('#ea580c');
  doc
    .fillColor('#ffffff')
    .font('Helvetica-Bold')
    .fontSize(22)
    .text(settings.restaurantName || 'TiffinDesk Kitchen', 48, 30);
  doc.font('Helvetica').fontSize(10).fillColor('#ffedd5');
  if (settings.address) doc.text(settings.address, 48, 58, { width: 320 });
  if (settings.contactNumber) doc.text(`Contact: ${settings.contactNumber}`, 48, 76);

  // Invoice badge on top right
  const isPaid = invoice.paymentStatus === 'Paid';
  doc
    .fillColor('#ffffff')
    .font('Helvetica-Bold')
    .fontSize(16)
    .text('INVOICE', 400, 32, { align: 'right' });
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#ffedd5')
    .text(monthLabel, 400, 54, { align: 'right' });
  doc.roundedRect(465, 72, 82, 22, 11).fill(isPaid ? '#10b981' : '#f59e0b');
  doc
    .fillColor('#ffffff')
    .font('Helvetica-Bold')
    .fontSize(10)
    .text(isPaid ? 'PAID' : 'PENDING', 465, 78, { width: 82, align: 'center' });

  doc.fillColor('#1c1917');
  let y = 136;

  // Customer details & invoice meta
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#78716c').text('BILLED TO', 48, y);
  doc.text('INVOICE DETAILS', 340, y);
  y += 16;

  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#1c1917')
    .text(customer.name || 'Customer', 48, y);
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#44403c')
    .text(`Invoice #: ${String(invoice._id).slice(-8).toUpperCase()}`, 340, y);
  y += 17;

  if (customer.whatsappNumber) doc.text(`WhatsApp: ${customer.whatsappNumber}`, 48, y);
  doc.text(`Period: ${monthLabel}`, 340, y);
  y += 15;

  if (customer.address) doc.text(customer.address, 48, y, { width: 260 });
  doc.text(`Plan: ${customer.planType} (${customer.mealPreference})`, 340, y);
  y += 15;

  if (isPaid && invoice.paidAt) {
    const paidDate = new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(invoice.paidAt));
    doc.fillColor('#047857').text(`Paid on: ${paidDate}`, 340, y);
    doc.fillColor('#44403c');
  }

  y += 38;

  // Summary Table Header
  doc.rect(48, y, 499, 26).fill('#f5f5f4');
  doc.fillColor('#57534e').font('Helvetica-Bold').fontSize(9.5);
  doc.text('DESCRIPTION', 60, y + 8);
  doc.text('QTY', 330, y + 8, { width: 50, align: 'right' });
  doc.text('RATE', 390, y + 8, { width: 65, align: 'right' });
  doc.text('AMOUNT', 460, y + 8, { width: 75, align: 'right' });
  y += 34;

  const rate = Number(customer.pricePerTiffin) || 0;
  const tiffinTotal = invoice.totalDelivered * rate;

  // Row: Delivered Tiffins
  doc.font('Helvetica').fontSize(10).fillColor('#1c1917');
  doc.text('Delivered Tiffins', 60, y);
  doc.text(String(invoice.totalDelivered), 330, y, { width: 50, align: 'right' });
  doc.text(formatINR(rate), 390, y, { width: 65, align: 'right' });
  doc.font('Helvetica-Bold').text(formatINR(tiffinTotal), 460, y, { width: 75, align: 'right' });
  y += 22;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e7e5e4').stroke();
  y += 10;

  // Row: Skipped Days
  doc.font('Helvetica').fillColor('#78716c');
  doc.text('Skipped / Leave Days (Excluded from billing)', 60, y);
  doc.text(String(invoice.totalSkipped), 330, y, { width: 50, align: 'right' });
  doc.text('—', 390, y, { width: 65, align: 'right' });
  doc.text(formatINR(0), 460, y, { width: 75, align: 'right' });
  y += 22;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e7e5e4').stroke();
  y += 10;

  // Extra items itemized
  if (extraLines.length > 0) {
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ea580c').text('EXTRA ITEMS', 60, y);
    y += 16;
    doc.font('Helvetica').fontSize(9.5).fillColor('#44403c');
    for (const extra of extraLines) {
      if (y > 700) {
        doc.addPage();
        y = 50;
      }
      doc.text(extra.label, 60, y, { width: 320 });
      doc.text(formatINR(extra.price), 460, y, { width: 75, align: 'right' });
      y += 17;
    }
    y += 4;
    doc.moveTo(48, y).lineTo(547, y).strokeColor('#e7e5e4').stroke();
    y += 12;
  } else if (invoice.extraCharges > 0) {
    doc.font('Helvetica').fontSize(10).fillColor('#1c1917');
    doc.text('Extra Items Total', 60, y);
    doc.text(formatINR(invoice.extraCharges), 460, y, { width: 75, align: 'right' });
    y += 22;
  }

  // Total box
  y += 8;
  doc.roundedRect(330, y, 217, 42, 8).fill('#fff7ed');
  doc.fillColor('#9a3412').font('Helvetica-Bold').fontSize(11).text('TOTAL PAYABLE', 345, y + 14);
  doc
    .fillColor('#ea580c')
    .font('Helvetica-Bold')
    .fontSize(14)
    .text(formatINR(invoice.totalAmount), 420, y + 12, { width: 115, align: 'right' });

  // UPI QR section (only when Pending and QR available)
  if (
    !isPaid &&
    invoice.upiQrDataUrl &&
    invoice.upiQrDataUrl.startsWith('data:image/png;base64,')
  ) {
    const qrTop = y + 66;
    if (qrTop + 130 < 760) {
      const base64 = invoice.upiQrDataUrl.replace(/^data:image\/png;base64,/, '');
      const qrBuffer = Buffer.from(base64, 'base64');
      doc.image(qrBuffer, 48, qrTop, { width: 110, height: 110 });
      doc
        .font('Helvetica-Bold')
        .fontSize(11)
        .fillColor('#1c1917')
        .text('Scan to Pay via UPI', 174, qrTop + 18);
      doc.font('Helvetica').fontSize(9.5).fillColor('#57534e');
      if (settings.upiId) doc.text(`UPI ID: ${settings.upiId}`, 174, qrTop + 38);
      doc.text(`Amount: ${formatINR(invoice.totalAmount)}`, 174, qrTop + 54);
      doc.text('Google Pay • PhonePe • Paytm • BHIM', 174, qrTop + 72);
    }
  }

  // Footer
  doc
    .font('Helvetica')
    .fontSize(8.5)
    .fillColor('#a8a29e')
    .text(
      `Thank you for choosing ${settings.restaurantName || 'TiffinDesk Kitchen'}! This is a computer-generated invoice.`,
      48,
      760,
      { width: 499, align: 'center' }
    );
}

function getPDFDocument() {
  const mod = require('pdfkit');
  return mod?.PDFDocument || mod?.default?.PDFDocument || mod?.default || mod;
}

async function generateInvoicePdfBuffer(invoice, customer) {
  const PDFDocument = getPDFDocument();
  const ctx = await prepareInvoiceContext(invoice, customer);

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    renderInvoiceDoc(doc, invoice, customer, ctx);
    doc.end();
  });

  return { buffer, fileName: ctx.fileName };
}

async function generateInvoicePdf(invoice, customer) {
  const PDFDocument = getPDFDocument();
  ensureInvoicesDir();
  const ctx = await prepareInvoiceContext(invoice, customer);
  const fullPath = path.join(INVOICES_DIR, ctx.fileName);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const stream = fs.createWriteStream(fullPath);

    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);
    renderInvoiceDoc(doc, invoice, customer, ctx);
    doc.end();
  });

  const relativePath = `invoices/${ctx.fileName}`;
  return { fullPath, relativePath, fileName: ctx.fileName };
}

module.exports = {
  generateInvoicePdf,
  generateInvoicePdfBuffer,
  INVOICES_DIR,
};
