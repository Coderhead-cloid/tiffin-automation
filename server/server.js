require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const connectDB = require('./src/config/db');
const authRoutes = require('./src/routes/authRoutes');
const dashboardRoutes = require('./src/routes/dashboardRoutes');
const customerRoutes = require('./src/routes/customerRoutes');
const menuRoutes = require('./src/routes/menuRoutes');
const logRoutes = require('./src/routes/logRoutes');
const invoiceRoutes = require('./src/routes/invoiceRoutes');
const billingRoutes = require('./src/routes/billingRoutes');
const settingsRoutes = require('./src/routes/settingsRoutes');
const paymentRoutes = require('./src/routes/paymentRoutes');
const posRoutes = require('./src/routes/posRoutes');
const tableOrderRoutes = require('./src/routes/tableOrderRoutes');
const { notFound, errorHandler } = require('./src/middleware/errorHandler');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet());

// Explicit CORS origin allowlist (never allow arbitrary origins)
const allowedOrigins = [
  process.env.CLIENT_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : null,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  process.env.NODE_ENV !== 'production' ? 'http://localhost:5173' : null,
].filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

// Capture raw body for webhook HMAC-SHA256 signature verification
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(cookieParser());

// General API rate limit
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many requests. Please try again later.' },
});

// Strict auth rate limit for login/setup/password endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/setup', authLimiter);
app.use('/api/auth/password', authLimiter);

// Health check (does not require DB)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'Tiffin Automation API', timestamp: new Date().toISOString() });
});

// Ensure MongoDB connection is ready (important for Vercel serverless cold starts)
app.use('/api', async (_req, _res, next) => {
  try {
    await connectDB();
    return next();
  } catch (err) {
    return next(err);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/menus', menuRoutes);
app.use('/api/logs', logRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/pos', posRoutes);
app.use('/api/table-orders', tableOrderRoutes);

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (require.main === module && !process.env.VERCEL) {
  const { startMonthlyBillingCron } = require('./jobs/monthlyBillingJob');
  connectDB()
    .then(() => {
      startMonthlyBillingCron();
      app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to connect to MongoDB:', err.message);
      process.exit(1);
    });
}

module.exports = app;
