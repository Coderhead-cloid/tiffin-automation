import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  Clock,
  IndianRupee,
  TrendingUp,
  ArrowRight,
  Utensils,
  AlertCircle,
} from 'lucide-react';
import api from '../api/client';

const OVERVIEW_CACHE_KEY = 'tiffin_overview_cache';

function readCachedOverview() {
  try {
    const raw = sessionStorage.getItem(OVERVIEW_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedOverview(data) {
  try {
    sessionStorage.setItem(OVERVIEW_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage errors
  }
}

function StatCard({ label, value, hint, icon: Icon, tone = 'brand' }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    rose: 'bg-rose-50 text-rose-600',
    amber: 'bg-amber-50 text-amber-600',
    sky: 'bg-sky-50 text-sky-600',
  };

  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
          <p className="mt-2 truncate text-2xl font-bold tracking-tight text-stone-900">{value}</p>
          {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const cached = readCachedOverview();
  const [data, setData] = useState(cached);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/dashboard/overview')
      .then((res) => {
        if (!active) return;
        setData(res.data);
        writeCachedOverview(res.data);
        setError('');
      })
      .catch((err) => {
        if (active && !cached) {
          setError(err.response?.data?.message || 'Could not load overview metrics.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((n) => (
          <div key={n} className="card h-28 animate-pulse bg-white/70 p-5" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="card flex items-center gap-3 border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{error || 'Could not load overview metrics.'}</span>
      </div>
    );
  }

  const { customers, todayDispatch, billing, recentLogs } = data;
  const totalTiffinsToday = todayDispatch.totalTiffins ?? todayDispatch.expectedMeals;

  return (
    <div className="space-y-6">
      {/* 5 Phase-3 Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Today's Total Tiffins"
          value={totalTiffinsToday}
          hint={`${todayDispatch.pending} pending • ${customers.active} active`}
          icon={Utensils}
          tone="brand"
        />
        <StatCard
          label="Delivered Today"
          value={todayDispatch.delivered}
          hint={`${todayDispatch.totalLogged} logs tracked`}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Skipped Today"
          value={todayDispatch.skipped}
          hint="Excluded from billing"
          icon={XCircle}
          tone="rose"
        />
        <StatCard
          label="Month Est. Revenue"
          value={`₹${(billing.estimatedRevenueThisMonth || 0).toLocaleString('en-IN')}`}
          hint={`${billing.monthDeliveredCount || 0} delivered this month`}
          icon={TrendingUp}
          tone="sky"
        />
        <StatCard
          label="Pending Payments"
          value={`₹${(billing.pendingAmount || 0).toLocaleString('en-IN')}`}
          hint={`${billing.pendingInvoicesCount} unpaid invoice(s)`}
          icon={IndianRupee}
          tone="amber"
        />
      </section>

      {/* Plan Breakdown + Quick Links */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">Active Subscription Plans</h2>
            <Link
              to="/customers"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
            >
              Manage customers <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-orange-50/70 p-4 ring-1 ring-orange-100">
              <p className="text-xs font-medium text-orange-700">Lunch Only</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">{customers.lunchOnly}</p>
            </div>
            <div className="rounded-xl bg-indigo-50/70 p-4 ring-1 ring-indigo-100">
              <p className="text-xs font-medium text-indigo-700">Dinner Only</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">{customers.dinnerOnly}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 p-4 ring-1 ring-emerald-100">
              <p className="text-xs font-medium text-emerald-700">Lunch + Dinner</p>
              <p className="mt-1 text-2xl font-bold text-stone-900">{customers.both}</p>
            </div>
          </div>
        </div>

        <div className="card p-5">
          <h2 className="mb-3 text-base font-semibold text-stone-900">Quick Actions</h2>
          <div className="space-y-2.5">
            <Link
              to="/dispatch"
              className="flex items-center justify-between rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm font-medium text-stone-800 transition hover:border-brand-300 hover:bg-brand-50/50"
            >
              <span>Open Daily Dispatch</span>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>
            <Link
              to="/billing"
              className="flex items-center justify-between rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm font-medium text-stone-800 transition hover:border-brand-300 hover:bg-brand-50/50"
            >
              <span>View Monthly Billing Report</span>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>
            <Link
              to="/customers"
              className="flex items-center justify-between rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm font-medium text-stone-800 transition hover:border-brand-300 hover:bg-brand-50/50"
            >
              <span>Manage Customers</span>
              <ArrowRight className="h-4 w-4 text-stone-400" />
            </Link>
          </div>
        </div>
      </section>

      {/* Today's Recent Activity */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <h2 className="text-base font-semibold text-stone-900">Today&apos;s Dispatch Log</h2>
          <Link to="/dispatch" className="text-xs font-semibold text-brand-600 hover:text-brand-700">
            View all
          </Link>
        </div>
        {recentLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center">
            <Clock className="h-6 w-6 text-stone-400" />
            <p className="text-sm font-medium text-stone-700">
              No dispatch logs recorded yet today.
            </p>
            <p className="text-xs text-stone-500">
              Head to Daily Dispatch to track today&apos;s lunch and dinner deliveries.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {recentLogs.map((log) => (
              <li
                key={log._id}
                className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-stone-900">
                    {log.customerId?.name || 'Customer'}
                  </p>
                  <p className="text-xs text-stone-500">{log.mealType}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    log.status === 'Delivered'
                      ? 'bg-emerald-50 text-emerald-700'
                      : log.status === 'Skipped'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {log.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
