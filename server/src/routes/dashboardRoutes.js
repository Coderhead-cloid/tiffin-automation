const express = require('express');
const Customer = require('../models/Customer');
const DailyLog = require('../models/DailyLog');
const Invoice = require('../models/Invoice');
const { protect } = require('../middleware/auth');

const router = express.Router();
router.use(protect);

function startOfTodayUTC() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

// GET /api/dashboard/overview
router.get('/overview', async (_req, res, next) => {
  try {
    const today = startOfTodayUTC();
    const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
    const currentMonth = today.getUTCMonth() + 1;
    const currentYear = today.getUTCFullYear();
    const monthStart = new Date(Date.UTC(currentYear, currentMonth - 1, 1));
    const monthEnd = new Date(Date.UTC(currentYear, currentMonth, 1));

    const [
      totalCustomers,
      activeCustomers,
      activeCustomerDocs,
      lunchPlanCount,
      dinnerPlanCount,
      bothPlanCount,
      todayLogs,
      monthDeliveredLogs,
      pendingInvoices,
      paidMonthInvoices,
    ] = await Promise.all([
      Customer.countDocuments(),
      Customer.countDocuments({ isActive: true }),
      Customer.find({ isActive: true }).select('_id pricePerTiffin'),
      Customer.countDocuments({ isActive: true, planType: 'Lunch' }),
      Customer.countDocuments({ isActive: true, planType: 'Dinner' }),
      Customer.countDocuments({ isActive: true, planType: 'Both' }),
      DailyLog.find({ date: { $gte: today, $lt: tomorrow } }).populate('customerId', 'name'),
      DailyLog.find({
        date: { $gte: monthStart, $lt: monthEnd },
        status: 'Delivered',
      }).select('customerId extraItems'),
      Invoice.find({ paymentStatus: 'Pending' }),
      Invoice.find({ month: currentMonth, year: currentYear, paymentStatus: 'Paid' }),
    ]);

    const todayDelivered = todayLogs.filter((l) => l.status === 'Delivered').length;
    const todaySkipped = todayLogs.filter((l) => l.status === 'Skipped').length;
    const todayPending = todayLogs.filter((l) => l.status === 'Pending').length;
    const expectedMeals = lunchPlanCount + dinnerPlanCount + bothPlanCount * 2;
    const todayTotalTiffins = Math.max(expectedMeals, todayLogs.length);

    // Current Month Estimated Revenue from delivered DailyLog records + extra items
    const priceByCustomer = new Map(
      activeCustomerDocs.map((c) => [String(c._id), Number(c.pricePerTiffin) || 0])
    );
    let currentMonthEstimatedRevenue = 0;
    for (const log of monthDeliveredLogs) {
      const rate = priceByCustomer.get(String(log.customerId)) || 0;
      const extras = Array.isArray(log.extraItems)
        ? log.extraItems.reduce((s, item) => s + (Number(item.price) || 0), 0)
        : 0;
      currentMonthEstimatedRevenue += rate + extras;
    }

    const pendingAmount = pendingInvoices.reduce((sum, inv) => sum + (inv.totalAmount || 0), 0);
    const collectedThisMonth = paidMonthInvoices.reduce(
      (sum, inv) => sum + (inv.totalAmount || 0),
      0
    );

    return res.json({
      date: today.toISOString(),
      month: currentMonth,
      year: currentYear,
      customers: {
        total: totalCustomers,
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
        totalLogged: todayLogs.length,
        expectedMeals,
      },
      billing: {
        estimatedRevenueThisMonth: currentMonthEstimatedRevenue,
        monthDeliveredCount: monthDeliveredLogs.length,
        pendingInvoicesCount: pendingInvoices.length,
        pendingAmount,
        collectedThisMonth,
      },
      recentLogs: todayLogs.slice(0, 6),
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
