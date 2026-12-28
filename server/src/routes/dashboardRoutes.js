const express = require('express');
const Customer = require('../models/Customer');
const DailyLog = require('../models/DailyLog');
const Invoice = require('../models/Invoice');
const { protect, requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(protect, requireAdmin);

function startOfTodayUTC() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// GET /api/dashboard/overview — collapsed into 3 lean parallel queries for fast response
router.get('/overview', async (_req, res, next) => {
  try {
    const today = startOfTodayUTC();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    const currentMonth = today.getUTCMonth() + 1;
    const currentYear = today.getUTCFullYear();
    const monthStart = new Date(Date.UTC(currentYear, currentMonth - 1, 1));
    const monthEnd = new Date(Date.UTC(currentYear, currentMonth, 1));

    // Only 3 lean queries in parallel instead of 10 separate round-trips
    const [customers, monthLogs, invoices] = await Promise.all([
      Customer.find({})
        .select('_id name isActive planType pricePerTiffin')
        .lean(),
      DailyLog.find({
        date: { $gte: monthStart, $lt: monthEnd },
      })
        .select('date customerId mealType status extraItems')
        .lean(),
      Invoice.find({
        $or: [
          { paymentStatus: 'Pending' },
          { month: currentMonth, year: currentYear, paymentStatus: 'Paid' },
        ],
      })
        .select('paymentStatus totalAmount month year')
        .lean(),
    ]);

    const customerMap = new Map();
    let activeCustomers = 0;
    let lunchPlanCount = 0;
    let dinnerPlanCount = 0;
    let bothPlanCount = 0;

    for (const c of customers) {
      const id = String(c._id);
      customerMap.set(id, c);
      if (!c.isActive) continue;
      activeCustomers += 1;
      if (c.planType === 'Lunch') lunchPlanCount += 1;
      else if (c.planType === 'Dinner') dinnerPlanCount += 1;
      else if (c.planType === 'Both') bothPlanCount += 1;
    }

    const todayMs = today.getTime();
    const tomorrowMs = tomorrow.getTime();

    let todayDelivered = 0;
    let todaySkipped = 0;
    let todayPending = 0;
    let todayTotalLogged = 0;
    const recentLogs = [];

    let monthDeliveredCount = 0;
    let currentMonthEstimatedRevenue = 0;

    for (const log of monthLogs) {
      const logTime = new Date(log.date).getTime();
      const isToday = logTime >= todayMs && logTime < tomorrowMs;
      const cid = String(log.customerId);
      const cust = customerMap.get(cid);

      if (isToday) {
        todayTotalLogged += 1;
        if (log.status === 'Delivered') todayDelivered += 1;
        else if (log.status === 'Skipped') todaySkipped += 1;
        else todayPending += 1;

        if (recentLogs.length < 6) {
          recentLogs.push({
            _id: log._id,
            mealType: log.mealType,
            status: log.status,
            customerId: cust ? { _id: cust._id, name: cust.name } : null,
          });
        }
      }

      if (log.status === 'Delivered' && cust?.isActive) {
        monthDeliveredCount += 1;
        const rate = Number(cust.pricePerTiffin) || 0;
        const extras = Array.isArray(log.extraItems)
          ? log.extraItems.reduce((s, item) => s + (Number(item.price) || 0), 0)
          : 0;
        currentMonthEstimatedRevenue += rate + extras;
      }
    }

    const expectedMeals = lunchPlanCount + dinnerPlanCount + bothPlanCount * 2;
    const todayTotalTiffins = Math.max(expectedMeals, todayTotalLogged);

    let pendingInvoicesCount = 0;
    let pendingAmount = 0;
    let collectedThisMonth = 0;

    for (const inv of invoices) {
      const amt = Number(inv.totalAmount) || 0;
      if (inv.paymentStatus === 'Pending') {
        pendingInvoicesCount += 1;
        pendingAmount += amt;
      } else if (
        inv.paymentStatus === 'Paid' &&
        inv.month === currentMonth &&
        inv.year === currentYear
      ) {
        collectedThisMonth += amt;
      }
    }

    res.set('Cache-Control', 'private, max-age=10, stale-while-revalidate=30');
    return res.json({
      date: today.toISOString(),
      month: currentMonth,
      year: currentYear,
      customers: {
        total: customers.length,
        active: activeCustomers,
        lunchOnly: lunchPlanCount,
        dinnerOnly: dinnerPlanCount,
        both: bothPlanCount,
      },
      todayDispatch: {
        totalTiffins: todayTotalTiffins,
        delivered: todayDelivered,
        skipped: todaySkipped,
        pending: todayPending,
        totalLogged: todayTotalLogged,
        expectedMeals,
      },
      billing: {
        estimatedRevenueThisMonth: currentMonthEstimatedRevenue,
        monthDeliveredCount,
        pendingInvoicesCount,
        pendingAmount,
        collectedThisMonth,
      },
      recentLogs,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
