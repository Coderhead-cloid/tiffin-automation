const crypto = require('crypto');

function getSigningSecret() {
  return process.env.JWT_SECRET || '';
}

function signReceiptUrl(invoiceId, ttlSeconds = 7 * 24 * 60 * 60) {
  const secret = getSigningSecret();
  if (!secret || !invoiceId) return '';
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${invoiceId}.${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `/api/invoices/${invoiceId}/receipt?exp=${exp}&sig=${sig}`;
}

function verifyReceiptSignature(invoiceId, expStr, sig) {
  const secret = getSigningSecret();
  if (!secret || !invoiceId || !expStr || typeof sig !== 'string') return false;

  const exp = Number(expStr);
  if (!Number.isInteger(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const payload = `${invoiceId}.${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

module.exports = { signReceiptUrl, verifyReceiptSignature };
