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

function formatShortDate(dateObj) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dateObj);
}

function formatDayMonth(dateObj) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dateObj);
}

async function prepareInvoiceContext(invoice, customer) {
  const settings = await RestaurantSettings.getSingleton();
  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;

  const monthStart = new Date(Date.UTC(invoice.year, invoice.month - 1, 1));
  const monthEnd = new Date(Date.UTC(invoice.year, invoice.month, 1));

  // Fetch ALL DailyLog records (Delivered, Skipped, Pending) for this customer & month
  const monthLogs = await DailyLog.find({
    customerId: customer._id,
    date: { $gte: monthStart, $lt: monthEnd },
  })
    .sort({ date: 1, mealType: 1 })
    .lean();

  const rate = Number(customer.pricePerTiffin) || 0;

  let totalDelivered = 0;
  let totalSkipped = 0;
  let extraCharges = 0;

  const extraLines = [];
  const skippedSummaryParts = [];
  const daysMap = new Map();

  for (const log of monthLogs) {
    const dt = new Date(log.date);
    const key = dt.toISOString().slice(0, 10);
    if (!daysMap.has(key)) {
      daysMap.set(key, {
        dateKey: key,
        dateLabel: formatShortDate(dt),
        shortDate: formatDayMonth(dt),
        lunch: null,
        dinner: null,
        dayExtras: [],
        dayAmount: 0,
      });
    }
    const day = daysMap.get(key);

    if (log.mealType === 'Lunch') day.lunch = log.status;
    if (log.mealType === 'Dinner') day.dinner = log.status;

    if (log.status === 'Delivered') {
      totalDelivered += 1;
      day.dayAmount += rate;
      if (Array.isArray(log.extraItems)) {
        for (const item of log.extraItems) {
          const p = Number(item.price) || 0;
          extraCharges += p;
          day.dayAmount += p;
          day.dayExtras.push(`${item.itemName} (Rs.${p})`);
          extraLines.push({
            label: `${item.itemName} (${day.shortDate} - ${log.mealType})`,
            price: p,
          });
        }
      }
    } else if (log.status === 'Skipped') {
      totalSkipped += 1;
    }
  }

  // Build readable skipped meals summary (e.g. "28 Dec (Dinner), 29 Dec (Both)")
  const dailyRows = Array.from(daysMap.values());
  for (const day of dailyRows) {
    const lSkip = day.lunch === 'Skipped';
    const dSkip = day.dinner === 'Skipped';
    if (lSkip && dSkip) skippedSummaryParts.push(`${day.shortDate} (Both)`);
    else if (lSkip) skippedSummaryParts.push(`${day.shortDate} (Lunch)`);
    else if (dSkip) skippedSummaryParts.push(`${day.shortDate} (Dinner)`);
  }

  const tiffinTotal = totalDelivered * rate;
  const totalAmount = tiffinTotal + extraCharges;

  const safeName = String(customer.name || 'customer')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const fileName = `invoice-${safeName}-${invoice.year}-${String(invoice.month).padStart(2, '0')}-${invoice._id}.pdf`;

  return {
    settings,
    monthLabel,
    rate,
    totalDelivered,
    totalSkipped,
    tiffinTotal,
    extraCharges,
    totalAmount,
    extraLines,
    dailyRows,
    skippedSummaryText: skippedSummaryParts.length > 0 ? skippedSummaryParts.join(', ') : 'None',
    fileName,
  };
}

function drawStatusText(doc, status, x, y, width) {
  if (status === 'Delivered') {
    doc.fillColor('#047857').font('Helvetica-Bold').text('Delivered', x, y, { width, align: 'center' });
  } else if (status === 'Skipped') {
    doc.fillColor('#be123c').font('Helvetica-Bold').text('Skipped', x, y, { width, align: 'center' });
  } else if (status === 'Pending') {
    doc.fillColor('#b45309').font('Helvetica').text('Pending', x, y, { width, align: 'center' });
  } else {
    doc.fillColor('#a8a29e').font('Helvetica').text('-', x, y, { width, align: 'center' });
  }
}

function renderInvoiceDoc(doc, invoice, customer, ctx) {
  const {
    settings,
    monthLabel,
    rate,
    totalDelivered,
    totalSkipped,
    tiffinTotal,
    extraCharges,
    totalAmount,
    dailyRows,
    skippedSummaryText,
  } = ctx;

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
  let y = 132;

  // Customer details & invoice meta
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#78716c').text('BILLED TO', 48, y);
  doc.text('INVOICE DETAILS', 340, y);
  y += 15;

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
  y += 16;

  if (customer.whatsappNumber) doc.text(`WhatsApp: ${customer.whatsappNumber}`, 48, y);
  doc.text(`Period: ${monthLabel}`, 340, y);
  y += 14;

  if (customer.address) doc.text(customer.address, 48, y, { width: 260 });
  doc.text(`Plan: ${customer.planType} (${customer.mealPreference})`, 340, y);
  y += 14;

  if (isPaid && invoice.paidAt) {
    const paidDate = new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(invoice.paidAt));
    doc.fillColor('#047857').text(`Paid on: ${paidDate}`, 340, y);
    doc.fillColor('#44403c');
  }

  y += 32;

  // Summary Table
  doc.rect(48, y, 499, 24).fill('#f5f5f4');
  doc.fillColor('#57534e').font('Helvetica-Bold').fontSize(9);
  doc.text('DESCRIPTION', 60, y + 7);
  doc.text('QTY', 330, y + 7, { width: 50, align: 'right' });
  doc.text('RATE', 390, y + 7, { width: 65, align: 'right' });
  doc.text('AMOUNT', 460, y + 7, { width: 75, align: 'right' });
  y += 32;

  doc.font('Helvetica').fontSize(10).fillColor('#1c1917');
  doc.text('Delivered Tiffins', 60, y);
  doc.text(String(totalDelivered), 330, y, { width: 50, align: 'right' });
  doc.text(formatINR(rate), 390, y, { width: 65, align: 'right' });
  doc.font('Helvetica-Bold').text(formatINR(tiffinTotal), 460, y, { width: 75, align: 'right' });
  y += 20;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e7e5e4').stroke();
  y += 8;

  doc.font('Helvetica').fillColor('#be123c');
  doc.text('Skipped / Leave Meals (Excluded from billing)', 60, y);
  doc.text(String(totalSkipped), 330, y, { width: 50, align: 'right' });
  doc.text('-', 390, y, { width: 65, align: 'right' });
  doc.text(formatINR(0), 460, y, { width: 75, align: 'right' });
  y += 20;
  doc.moveTo(48, y).lineTo(547, y).strokeColor('#e7e5e4').stroke();
  y += 8;

  if (extraCharges > 0) {
    doc.font('Helvetica').fillColor('#1c1917');
    doc.text('Extra Add-on Items Total', 60, y);
    doc.text('-', 330, y, { width: 50, align: 'right' });
    doc.text('-', 390, y, { width: 65, align: 'right' });
    doc.font('Helvetica-Bold').text(formatINR(extraCharges), 460, y, { width: 75, align: 'right' });
    y += 20;
    doc.moveTo(48, y).lineTo(547, y).strokeColor('#e7e5e4').stroke();
    y += 8;
  }

  // Skipped Dates Callout
  if (totalSkipped > 0) {
    doc.roundedRect(48, y + 4, 499, 34, 6).fill('#fff1f2');
    doc
      .fillColor('#9f1239')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('SKIPPED MEALS (NOT CHARGED): ', 58, y + 14, { continued: true });
    doc.font('Helvetica').text(skippedSummaryText, { width: 475 });
    y += 46;
  }

  // Total Payable Highlight Box
  y += 6;
  doc.roundedRect(330, y, 217, 38, 8).fill('#fff7ed');
  doc.fillColor('#9a3412').font('Helvetica-Bold').fontSize(10.5).text('TOTAL PAYABLE', 344, y + 13);
  doc
    .fillColor('#ea580c')
    .font('Helvetica-Bold')
    .fontSize(13.5)
    .text(formatINR(totalAmount), 420, y + 11, { width: 115, align: 'right' });
  y += 56;

  // DAY-BY-DAY MEAL LOG TABLE
  if (dailyRows.length > 0) {
    if (y > 680) {
      doc.addPage();
      y = 48;
    }

    doc
      .fillColor('#1c1917')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text('DAY-BY-DAY MEAL LOG (LUNCH & DINNER)', 48, y);
    y += 16;

    // Header row
    const drawLogHeader = (topY) => {
      doc.rect(48, topY, 499, 22).fill('#292524');
      doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
      doc.text('DATE', 56, topY + 7, { width: 90 });
      doc.text('LUNCH', 150, topY + 7, { width: 70, align: 'center' });
      doc.text('DINNER', 225, topY + 7, { width: 70, align: 'center' });
      doc.text('EXTRAS', 300, topY + 7, { width: 155 });
      doc.text('DAY TOTAL', 460, topY + 7, { width: 78, align: 'right' });
      return topY + 22;
    };

    y = drawLogHeader(y);

    dailyRows.forEach((day, idx) => {
      if (y > 730) {
        doc.addPage();
        y = drawLogHeader(48);
      }

      if (idx % 2 === 1) {
        doc.rect(48, y, 499, 20).fill('#fafaf9');
      }

      doc.font('Helvetica').fontSize(8.5).fillColor('#1c1917');
      doc.text(day.dateLabel, 56, y + 6, { width: 90 });
      drawStatusText(doc, day.lunch, 150, y + 6, 70);
      drawStatusText(doc, day.dinner, 225, y + 6, 70);

      doc.font('Helvetica').fontSize(8).fillColor('#57534e');
      const extrasStr = day.dayExtras.length > 0 ? day.dayExtras.join(', ') : '-';
      doc.text(extrasStr, 300, y + 6, { width: 155, ellipsis: true, lineBreak: false });

      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1c1917');
      doc.text(formatINR(day.dayAmount), 460, y + 6, { width: 78, align: 'right' });

      y += 20;
      doc.moveTo(48, y).lineTo(547, y).strokeColor('#f5f5f4').stroke();
    });

    y += 14;
  }

  // UPI QR section (only when Pending and QR available)
  if (
    !isPaid &&
    invoice.upiQrDataUrl &&
    invoice.upiQrDataUrl.startsWith('data:image/png;base64,')
  ) {
    if (y + 125 > 760) {
      doc.addPage();
      y = 48;
    }
    const base64 = invoice.upiQrDataUrl.replace(/^data:image\/png;base64,/, '');
    const qrBuffer = Buffer.from(base64, 'base64');
    doc.image(qrBuffer, 48, y, { width: 100, height: 100 });
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#1c1917')
      .text('Scan to Pay via UPI', 164, y + 16);
    doc.font('Helvetica').fontSize(9.5).fillColor('#57534e');
    if (settings.upiId) doc.text(`UPI ID: ${settings.upiId}`, 164, y + 36);
    doc.text(`Amount: ${formatINR(totalAmount)}`, 164, y + 52);
    doc.text('Google Pay • PhonePe • Paytm • BHIM', 164, y + 68);
  }

  // Footer
  doc
    .font('Helvetica')
    .fontSize(8)
    .fillColor('#a8a29e')
    .text(
      `Thank you for choosing ${settings.restaurantName || 'TiffinDesk Kitchen'}! This is a computer-generated invoice with live day-by-day meal logs.`,
      48,
      772,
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
