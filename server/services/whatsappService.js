const fs = require('fs');
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const GRAPH_API_VERSION = 'v20.0';

function getConfig() {
  const token = (process.env.WHATSAPP_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  return {
    token,
    phoneNumberId,
    isConfigured: Boolean(token && phoneNumberId),
  };
}

function assertConfigured() {
  const cfg = getConfig();
  if (!cfg.isConfigured) {
    const missing = [];
    if (!cfg.token) missing.push('WHATSAPP_TOKEN');
    if (!cfg.phoneNumberId) missing.push('WHATSAPP_PHONE_NUMBER_ID');
    const err = new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
    err.statusCode = 503;
    err.code = 'WHATSAPP_NOT_CONFIGURED';
    throw err;
  }
  return cfg;
}

/**
 * Formats any phone number as digits-only with country code: 91XXXXXXXXXX.
 * Strips +, spaces, dashes, brackets. Prepends 91 if a 10-digit Indian mobile number is given.
 */
function formatWhatsAppNumber(number) {
  let digits = String(number || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = `91${digits}`;
  }
  return digits;
}

function resolveLocalPath(pathOrUrl) {
  if (!pathOrUrl || /^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('data:')) {
    return null;
  }
  if (path.isAbsolute(pathOrUrl)) {
    return fs.existsSync(pathOrUrl) ? pathOrUrl : null;
  }
  const resolved = path.join(__dirname, '..', pathOrUrl);
  if (fs.existsSync(resolved)) {
    return resolved;
  }
  if (process.env.VERCEL) {
    const tmpCandidate = path.join('/tmp', 'bill-cards', path.basename(pathOrUrl));
    if (fs.existsSync(tmpCandidate)) {
      return tmpCandidate;
    }
  }
  return null;
}

function extractMetaError(axiosErr) {
  const metaErr = axiosErr?.response?.data?.error;
  return {
    httpStatus: axiosErr?.response?.status || 500,
    code: metaErr?.code || axiosErr?.code || 'WHATSAPP_API_ERROR',
    type: metaErr?.type || 'APIError',
    message: metaErr?.message || axiosErr?.message || 'Unknown Meta WhatsApp API error',
    error_subcode: metaErr?.error_subcode,
    fbtrace_id: metaErr?.fbtrace_id,
    raw: axiosErr?.response?.data || null,
  };
}

/**
 * Uploads a local PNG image to Meta WhatsApp Cloud API Media endpoint using form-data + axios.
 * Returns { mediaId, metaResponse }.
 */
async function uploadMediaToWhatsApp(localFilePath, mimeType = 'image/png') {
  const { token, phoneNumberId } = assertConfigured();
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/media`;

  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', fs.createReadStream(localFilePath), {
    filename: path.basename(localFilePath),
    contentType: mimeType,
  });

  try {
    const response = await axios.post(url, form, {
      headers: {
        Authorization: `Bearer ${token}`,
        ...form.getHeaders(),
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 20000,
    });

    console.log('[WhatsApp Media Upload OK]', JSON.stringify(response.data));
    if (!response.data?.id) {
      throw new Error('Meta Media API did not return a media_id.');
    }
    return { mediaId: response.data.id, metaResponse: response.data };
  } catch (err) {
    const parsed = extractMetaError(err);
    console.error('[WhatsApp Media Upload FAILED]', JSON.stringify(parsed));
    const error = new Error(parsed.message);
    error.statusCode = parsed.httpStatus;
    error.metaError = parsed;
    throw error;
  }
}

async function sendMetaMessage(payload) {
  const { token, phoneNumberId } = assertConfigured();
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  try {
    const response = await axios.post(
      url,
      {
        messaging_product: 'whatsapp',
        ...payload,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        timeout: 20000,
      }
    );

    console.log('[WhatsApp Send OK]', JSON.stringify(response.data));
    return response.data;
  } catch (err) {
    const parsed = extractMetaError(err);
    console.error('[WhatsApp Send FAILED]', JSON.stringify(parsed));
    const error = new Error(parsed.message);
    error.statusCode = parsed.httpStatus;
    error.metaError = parsed;
    throw error;
  }
}

/**
 * True background auto-send via Meta WhatsApp Cloud API (v20.0).
 * 1) Uploads the generated PNG bill/QR image via /media to obtain media_id.
 * 2) Sends type: "image" message with caption to 91XXXXXXXXXX.
 * 3) If image upload fails, falls back to plain text with exact amount + UPI link.
 * NEVER returns fake success when WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID is missing or invalid.
 */
async function sendMonthlyBill(customer, invoice, billCardImagePath, options = {}) {
  assertConfigured();

  const to = formatWhatsAppNumber(customer?.whatsappNumber);
  if (!to || to.length < 11) {
    const err = new Error(`Invalid WhatsApp phone number: "${customer?.whatsappNumber || ''}"`);
    err.statusCode = 400;
    err.code = 'INVALID_PHONE_NUMBER';
    throw err;
  }

  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;
  const restaurantName = options.restaurantName || 'TiffinDesk Kitchen';
  const amountStr = Number(invoice.totalAmount || 0).toLocaleString('en-IN');

  const mealBreakdown =
    options.lunchDelivered != null || options.dinnerDelivered != null
      ? ` (Lunch: ${options.lunchDelivered || 0}, Dinner: ${options.dinnerDelivered || 0})`
      : '';

  const captionLines = [
    `Hello ${customer?.name || 'Customer'},`,
    `Your monthly tiffin bill from *${restaurantName}* for *${monthLabel}* is *₹${amountStr}*.`,
    `Delivered: ${invoice.totalDelivered ?? 0}${mealBreakdown} | Skipped: ${invoice.totalSkipped ?? 0} (excluded) | Extras: ₹${Number(invoice.extraCharges || 0).toLocaleString('en-IN')}`,
  ];
  if (options.upiId) captionLines.push(`UPI ID: ${options.upiId}`);
  if (options.upiString) captionLines.push(`Pay via UPI: ${options.upiString}`);
  captionLines.push('Please scan the QR code to pay. Thank you!');

  const caption = captionLines.join('\n');
  const localPath = resolveLocalPath(billCardImagePath);

  let mediaId = null;
  let imageUploadError = null;
  let mode = 'image';
  let metaResponse;

  if (localPath) {
    try {
      const upload = await uploadMediaToWhatsApp(localPath, 'image/png');
      mediaId = upload.mediaId;

      metaResponse = await sendMetaMessage({
        to,
        type: 'image',
        image: {
          id: mediaId,
          caption,
        },
      });
    } catch (uploadErr) {
      imageUploadError = uploadErr.metaError || { message: uploadErr.message };
      console.warn(
        '[WhatsApp] Image upload/send failed, attempting plain text fallback:',
        imageUploadError.message
      );
      mode = 'text-fallback';
      metaResponse = await sendMetaMessage({
        to,
        type: 'text',
        text: {
          preview_url: false,
          body: caption,
        },
      });
    }
  } else {
    imageUploadError = { message: 'Bill image file not found on server; sent plain text instead.' };
    mode = 'text-fallback';
    metaResponse = await sendMetaMessage({
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: caption,
      },
    });
  }

  const messageId = metaResponse?.messages?.[0]?.id || null;
  return {
    sent: Boolean(messageId),
    mode,
    to,
    mediaId,
    messageId,
    imageUploadError,
    metaResponse,
  };
}

/**
 * Sends a payment confirmation message via Meta WhatsApp Cloud API.
 */
async function sendPaymentReceipt(customer, invoice, pdfUrl, options = {}) {
  assertConfigured();

  const to = formatWhatsAppNumber(customer?.whatsappNumber);
  if (!to || to.length < 11) {
    const err = new Error(`Invalid WhatsApp phone number: "${customer?.whatsappNumber || ''}"`);
    err.statusCode = 400;
    throw err;
  }

  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;
  const restaurantName = options.restaurantName || 'TiffinDesk Kitchen';
  const amountStr = Number(invoice.totalAmount || 0).toLocaleString('en-IN');

  const body = [
    `Hello ${customer?.name || 'Customer'},`,
    `Payment received! Thank you for paying *₹${amountStr}* for your *${monthLabel}* tiffin bill at *${restaurantName}*.`,
    pdfUrl ? `Receipt: ${pdfUrl}` : '',
    'Status: *PAID*',
  ]
    .filter(Boolean)
    .join('\n');

  const isPublicPdf = typeof pdfUrl === 'string' && /^https?:\/\//i.test(pdfUrl) && !pdfUrl.includes('localhost');

  const metaResponse = isPublicPdf
    ? await sendMetaMessage({
        to,
        type: 'document',
        document: {
          link: pdfUrl,
          filename: `TiffinReceipt-${invoice.year}-${String(invoice.month).padStart(2, '0')}.pdf`,
          caption: body,
        },
      })
    : await sendMetaMessage({
        to,
        type: 'text',
        text: {
          preview_url: false,
          body,
        },
      });

  const messageId = metaResponse?.messages?.[0]?.id || null;
  return {
    sent: Boolean(messageId),
    mode: isPublicPdf ? 'document' : 'text',
    to,
    messageId,
    metaResponse,
  };
}

module.exports = {
  sendMonthlyBill,
  sendPaymentReceipt,
  uploadMediaToWhatsApp,
  sendMetaMessage,
  formatWhatsAppNumber,
  extractMetaError,
  getConfig,
  assertConfigured,
};
