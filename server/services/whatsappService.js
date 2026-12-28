const fs = require('fs');
const path = require('path');

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const GRAPH_API_VERSION = process.env.WHATSAPP_API_VERSION || 'v20.0';

function getConfig() {
  const token = (process.env.WHATSAPP_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  return {
    token,
    phoneNumberId,
    isConfigured: Boolean(token && phoneNumberId),
  };
}

function normalizePhone(number) {
  return String(number || '').replace(/\D/g, '');
}

function buildWaMeLink(whatsappNumber, messageText) {
  const digits = normalizePhone(whatsappNumber);
  if (!digits) return '';
  return `https://wa.me/${digits}?text=${encodeURIComponent(messageText)}`;
}

async function uploadMediaToWhatsApp(localFilePath, mimeType = 'image/png') {
  const { token, phoneNumberId } = getConfig();
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/media`;

  const fileBuffer = fs.readFileSync(localFilePath);
  const fileName = path.basename(localFilePath);

  const formData = new FormData();
  formData.append('messaging_product', 'whatsapp');
  formData.append('type', mimeType);
  formData.append('file', new Blob([fileBuffer], { type: mimeType }), fileName);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.id) {
    const errMsg = data?.error?.message || `WhatsApp Media Upload error (${response.status})`;
    const error = new Error(errMsg);
    error.statusCode = response.status;
    error.details = data;
    throw error;
  }

  return data.id;
}

async function callWhatsAppCloudApi(payload) {
  const { token, phoneNumberId } = getConfig();
  const url = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      ...payload,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `WhatsApp API error (${response.status})`;
    const error = new Error(errMsg);
    error.statusCode = response.status;
    error.details = data;
    throw error;
  }
  return data;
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

/**
 * Dual-mode monthly bill sender.
 * Uploads the generated Bill Card PNG to Meta Cloud API Media endpoint to get media_id
 * and sends an image message with the concise caption.
 * Falls back cleanly to simulated send + wa.me link when WHATSAPP_TOKEN is not configured.
 */
async function sendMonthlyBill(customer, invoice, billCardImageUrl, _options = {}) {
  const to = normalizePhone(customer?.whatsappNumber);
  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;
  const amountStr = Number(invoice.totalAmount || 0).toLocaleString('en-IN');

  const caption = `Hello ${customer?.name || 'Customer'}, your tiffin bill for ${monthLabel} is ₹${amountStr}. Please scan the QR code in the card above to pay. Thank you!`;
  const waMeLink = buildWaMeLink(customer?.whatsappNumber, caption);
  const { isConfigured } = getConfig();

  if (!isConfigured) {
    return {
      sent: false,
      simulated: true,
      mode: 'fallback',
      to,
      messageText: caption,
      waMeLink,
      billCardImageUrl: billCardImageUrl || '',
      reason: 'WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured in server/.env',
    };
  }

  const localPath = resolveLocalPath(billCardImageUrl);
  const isPublicUrl = typeof billCardImageUrl === 'string' && /^https?:\/\//i.test(billCardImageUrl);

  let mediaId = null;
  let apiResponse;

  if (localPath) {
    mediaId = await uploadMediaToWhatsApp(localPath, 'image/png');
    apiResponse = await callWhatsAppCloudApi({
      to,
      type: 'image',
      image: {
        id: mediaId,
        caption,
      },
    });
  } else if (isPublicUrl) {
    apiResponse = await callWhatsAppCloudApi({
      to,
      type: 'image',
      image: {
        link: billCardImageUrl,
        caption,
      },
    });
  } else {
    apiResponse = await callWhatsAppCloudApi({
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: caption,
      },
    });
  }

  return {
    sent: true,
    simulated: false,
    mode: 'cloud-api',
    to,
    mediaId,
    messageText: caption,
    waMeLink,
    billCardImageUrl: billCardImageUrl || '',
    apiResponse,
  };
}

/**
 * Sends a payment confirmation message with the paid invoice PDF URL.
 */
async function sendPaymentReceipt(customer, invoice, pdfUrl, options = {}) {
  const to = normalizePhone(customer?.whatsappNumber);
  const monthLabel = `${MONTH_NAMES[(invoice.month || 1) - 1]} ${invoice.year}`;
  const restaurantName = options.restaurantName || 'TiffinDesk Kitchen';
  const amountStr = Number(invoice.totalAmount || 0).toLocaleString('en-IN');

  const messageText = [
    `Hello ${customer?.name || 'Customer'},`,
    `Payment received! Thank you for paying *₹${amountStr}* for your *${monthLabel}* tiffin bill at *${restaurantName}*.`,
    pdfUrl ? `Download your paid receipt: ${pdfUrl}` : '',
    '',
    'Status: *PAID* ✅',
  ]
    .filter(Boolean)
    .join('\n');

  const waMeLink = buildWaMeLink(customer?.whatsappNumber, messageText);
  const { isConfigured } = getConfig();

  if (!isConfigured) {
    return {
      sent: false,
      simulated: true,
      mode: 'fallback',
      to,
      messageText,
      waMeLink,
      pdfUrl,
      reason: 'WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID is not configured in server/.env',
    };
  }

  const isPublicPdf = typeof pdfUrl === 'string' && /^https?:\/\//i.test(pdfUrl);
  let apiResponse;

  if (isPublicPdf) {
    apiResponse = await callWhatsAppCloudApi({
      to,
      type: 'document',
      document: {
        link: pdfUrl,
        filename: `TiffinReceipt-${invoice.year}-${String(invoice.month).padStart(2, '0')}.pdf`,
        caption: messageText,
      },
    });
  } else {
    apiResponse = await callWhatsAppCloudApi({
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: messageText,
      },
    });
  }

  return {
    sent: true,
    simulated: false,
    mode: 'cloud-api',
    to,
    messageText,
    waMeLink,
    pdfUrl,
    apiResponse,
  };
}

module.exports = {
  sendMonthlyBill,
  sendPaymentReceipt,
  uploadMediaToWhatsApp,
  buildWaMeLink,
  getConfig,
};
