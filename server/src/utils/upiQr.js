const QRCode = require('qrcode');

function buildUpiIntentString({ upiId, restaurantName, amount }) {
  const pa = String(upiId || '').trim();
  const pn = String(restaurantName || 'TiffinDesk').trim();
  const numAmount = Number(amount) || 0;

  if (!pa || numAmount <= 0) {
    return '';
  }

  const am = numAmount.toFixed(2);
  return `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&am=${am}&cu=INR`;
}

async function generateUpiQrDataUrl({ upiId, restaurantName, amount }) {
  const upiString = buildUpiIntentString({ upiId, restaurantName, amount });
  if (!upiString) {
    return { upiString: '', dataUrl: '' };
  }

  const dataUrl = await QRCode.toDataURL(upiString, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#1c1917',
      light: '#ffffff',
    },
  });

  return { upiString, dataUrl };
}

module.exports = { buildUpiIntentString, generateUpiQrDataUrl };
