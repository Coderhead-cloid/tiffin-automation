import { useEffect, useState, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Save,
  Pencil,
  CheckCircle2,
  XCircle,
  Plus,
  X,
  CheckCheck,
  Loader2,
  UtensilsCrossed,
  Sun,
  Moon,
  AlertCircle,
} from 'lucide-react';
import api from '../api/client';

const QUICK_EXTRAS = [
  { itemName: 'Extra Roti', price: 10 },
  { itemName: 'Raita', price: 25 },
  { itemName: 'Curd', price: 20 },
  { itemName: 'Papad', price: 15 },
  { itemName: 'Gulab Jamun', price: 30 },
  { itemName: 'Extra Sabzi', price: 40 },
];

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatReadableDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function parseMenuText(text) {
  return String(text || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function DispatchPage() {
  const todayStr = getTodayStr();
  const [date, setDate] = useState(todayStr);
  const [mealSlot, setMealSlot] = useState(() => (new Date().getHours() < 15 ? 'Lunch' : 'Dinner'));

  // Menu state
  const [lunchItems, setLunchItems] = useState([]);
  const [lunchNonVegItems, setLunchNonVegItems] = useState([]);
  const [dinnerItems, setDinnerItems] = useState([]);
  const [dinnerNonVegItems, setDinnerNonVegItems] = useState([]);
  const [editingMenu, setEditingMenu] = useState(false);
  const [lunchDraft, setLunchDraft] = useState('');
  const [lunchNonVegDraft, setLunchNonVegDraft] = useState('');
  const [dinnerDraft, setDinnerDraft] = useState('');
  const [dinnerNonVegDraft, setDinnerNonVegDraft] = useState('');
  const [savingMenu, setSavingMenu] = useState(false);

  // Logs state
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyLogId, setBusyLogId] = useState(null);
  const [bulkDelivering, setBulkDelivering] = useState(false);

  // + Extra modal state
  const [extraModalLog, setExtraModalLog] = useState(null);
  const [extraName, setExtraName] = useState('');
  const [extraPrice, setExtraPrice] = useState('');
  const [savingExtra, setSavingExtra] = useState(false);
  const [extraError, setExtraError] = useState('');

  // Feedback
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const showToast = (msg) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 3000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [menuRes, logsRes] = await Promise.all([
        api.get('/menus', { params: { date } }),
        api.get('/logs', { params: { date, mealType: mealSlot } }),
      ]);
      const lItems = menuRes.data.menu?.lunchItems || [];
      const lNvItems = menuRes.data.menu?.lunchNonVegItems || [];
      const dItems = menuRes.data.menu?.dinnerItems || [];
      const dNvItems = menuRes.data.menu?.dinnerNonVegItems || [];
      setLunchItems(lItems);
      setLunchNonVegItems(lNvItems);
      setDinnerItems(dItems);
      setDinnerNonVegItems(dNvItems);
      setLunchDraft(lItems.join(', '));
      setLunchNonVegDraft(lNvItems.join(', '));
      setDinnerDraft(dItems.join(', '));
      setDinnerNonVegDraft(dNvItems.join(', '));
      setLogs(logsRes.data.logs || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dispatch data.');
    } finally {
      setLoading(false);
    }
  }, [date, mealSlot]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveMenu = async (e) => {
    e.preventDefault();
    setSavingMenu(true);
    setError('');
    try {
      const res = await api.put('/menus', {
        date,
        lunchItems: parseMenuText(lunchDraft),
        lunchNonVegItems: parseMenuText(lunchNonVegDraft),
        dinnerItems: parseMenuText(dinnerDraft),
        dinnerNonVegItems: parseMenuText(dinnerNonVegDraft),
      });
      const updatedLunch = res.data.menu?.lunchItems || [];
      const updatedLunchNv = res.data.menu?.lunchNonVegItems || [];
      const updatedDinner = res.data.menu?.dinnerItems || [];
      const updatedDinnerNv = res.data.menu?.dinnerNonVegItems || [];
      setLunchItems(updatedLunch);
      setLunchNonVegItems(updatedLunchNv);
      setDinnerItems(updatedDinner);
      setDinnerNonVegItems(updatedDinnerNv);
      setLunchDraft(updatedLunch.join(', '));
      setLunchNonVegDraft(updatedLunchNv.join(', '));
      setDinnerDraft(updatedDinner.join(', '));
      setDinnerNonVegDraft(updatedDinnerNv.join(', '));
      setEditingMenu(false);
      showToast('Menu saved to database.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save menu.');
    } finally {
      setSavingMenu(false);
    }
  };

  const handleStatusChange = async (log, status) => {
    setBusyLogId(log._id);
    setError('');
    try {
      const res = await api.patch(`/logs/${log._id}`, { status });
      setLogs((prev) => prev.map((item) => (item._id === log._id ? res.data.log : item)));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update status.');
    } finally {
      setBusyLogId(null);
    }
  };

  const handleBulkDeliver = async () => {
    const pendingCount = logs.filter((l) => l.status === 'Pending').length;
    if (pendingCount === 0) return;

    setBulkDelivering(true);
    setError('');
    try {
      const res = await api.post('/logs/bulk-deliver', { date, mealType: mealSlot });
      await loadData();
      showToast(res.data.message || `Marked ${pendingCount} pending as Delivered.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Bulk update failed.');
    } finally {
      setBulkDelivering(false);
    }
  };

  const openExtraModal = (log) => {
    setExtraModalLog(log);
    setExtraName('');
    setExtraPrice('');
    setExtraError('');
  };

  const handleAddExtra = async (e) => {
    e.preventDefault();
    if (!extraModalLog) return;
    setSavingExtra(true);
    setExtraError('');
    try {
      const res = await api.post(`/logs/${extraModalLog._id}/extras`, {
        itemName: extraName.trim(),
        price: Number(extraPrice),
      });
      setLogs((prev) =>
        prev.map((item) => (item._id === extraModalLog._id ? res.data.log : item))
      );
      setExtraModalLog(null);
      showToast(`Added "${extraName.trim()}" to ${extraModalLog.customerId?.name || 'customer'}.`);
    } catch (err) {
      setExtraError(err.response?.data?.message || 'Could not add extra item.');
    } finally {
      setSavingExtra(false);
    }
  };

  const handleRemoveExtra = async (logId, index) => {
    setBusyLogId(logId);
    setError('');
    try {
      const res = await api.delete(`/logs/${logId}/extras/${index}`);
      setLogs((prev) => prev.map((item) => (item._id === logId ? res.data.log : item)));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove extra item.');
    } finally {
      setBusyLogId(null);
    }
  };

  const deliveredCount = logs.filter((l) => l.status === 'Delivered').length;
  const skippedCount = logs.filter((l) => l.status === 'Skipped').length;
  const pendingCount = logs.filter((l) => l.status === 'Pending').length;
  const extrasTotal = logs.reduce(
    (sum, log) => sum + (log.extraItems || []).reduce((s, i) => s + (Number(i.price) || 0), 0),
    0
  );

  return (
    <div className="space-y-5">
      {/* Feedback Banners */}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Top Date Picker & Meal Slot Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-stone-200 bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setDate((d) => shiftDate(d, -1))}
              className="rounded-lg p-1.5 text-stone-600 transition hover:bg-stone-100"
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="border-0 bg-transparent px-2 text-sm font-semibold text-stone-900 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setDate((d) => shiftDate(d, 1))}
              className="rounded-lg p-1.5 text-stone-600 transition hover:bg-stone-100"
              aria-label="Next day"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {date !== todayStr && (
            <button
              type="button"
              onClick={() => setDate(todayStr)}
              className="btn-secondary py-2 text-xs"
            >
              Today
            </button>
          )}
        </div>

        {/* Lunch / Dinner Toggle */}
        <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setMealSlot('Lunch')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              mealSlot === 'Lunch'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            Lunch
          </button>
          <button
            type="button"
            onClick={() => setMealSlot('Dinner')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              mealSlot === 'Dinner'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            Dinner
          </button>
        </div>
      </div>

      {/* Editable Today's Menu Card */}
      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold leading-tight text-stone-900">
                {date === todayStr ? "Today's Menu" : `Menu • ${formatReadableDate(date)}`}
              </h2>
              <p className="text-xs text-stone-500">Tap edit to update Lunch &amp; Dinner items</p>
            </div>
          </div>

          {!editingMenu ? (
            <button
              type="button"
              onClick={() => setEditingMenu(true)}
              className="btn-secondary py-1.5 text-xs"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Menu
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingMenu(false);
                setLunchDraft(lunchItems.join(', '));
                setLunchNonVegDraft(lunchNonVegItems.join(', '));
                setDinnerDraft(dinnerItems.join(', '));
                setDinnerNonVegDraft(dinnerNonVegItems.join(', '));
              }}
              className="btn-secondary py-1.5 text-xs"
            >
              Cancel
            </button>
          )}
        </div>

        {!editingMenu ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div
              className={`space-y-3 rounded-xl border p-3.5 transition ${
                mealSlot === 'Lunch'
                  ? 'border-brand-200 bg-orange-50/50'
                  : 'border-stone-100 bg-stone-50/60'
              }`}
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-orange-700">
                <Sun className="h-3.5 w-3.5" />
                Lunch Menu
              </p>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-emerald-700">Veg</p>
                {lunchItems.length === 0 ? (
                  <p className="text-xs text-stone-400">No veg lunch items added.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {lunchItems.map((item, idx) => (
                      <span
                        key={`lv-${item}-${idx}`}
                        className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-stone-700 ring-1 ring-emerald-200/80"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-rose-700">Non-Veg</p>
                {lunchNonVegItems.length === 0 ? (
                  <p className="text-xs text-stone-400">No non-veg lunch items added.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {lunchNonVegItems.map((item, idx) => (
                      <span
                        key={`lnv-${item}-${idx}`}
                        className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-stone-700 ring-1 ring-rose-200/80"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div
              className={`space-y-3 rounded-xl border p-3.5 transition ${
                mealSlot === 'Dinner'
                  ? 'border-indigo-200 bg-indigo-50/50'
                  : 'border-stone-100 bg-stone-50/60'
              }`}
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                <Moon className="h-3.5 w-3.5" />
                Dinner Menu
              </p>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-emerald-700">Veg</p>
                {dinnerItems.length === 0 ? (
                  <p className="text-xs text-stone-400">No veg dinner items added.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {dinnerItems.map((item, idx) => (
                      <span
                        key={`dv-${item}-${idx}`}
                        className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-stone-700 ring-1 ring-emerald-200/80"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-rose-700">Non-Veg</p>
                {dinnerNonVegItems.length === 0 ? (
                  <p className="text-xs text-stone-400">No non-veg dinner items added.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {dinnerNonVegItems.map((item, idx) => (
                      <span
                        key={`dnv-${item}-${idx}`}
                        className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-stone-700 ring-1 ring-rose-200/80"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveMenu} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-emerald-700">
                  Lunch — Veg Items (comma separated)
                </label>
                <input
                  value={lunchDraft}
                  onChange={(e) => setLunchDraft(e.target.value)}
                  placeholder="Dal Tadka, Jeera Rice, 3 Phulka Roti, Salad"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-rose-700">
                  Lunch — Non-Veg Items (comma separated)
                </label>
                <input
                  value={lunchNonVegDraft}
                  onChange={(e) => setLunchNonVegDraft(e.target.value)}
                  placeholder="Chicken Curry, Jeera Rice, 3 Phulka Roti, Salad"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-emerald-700">
                  Dinner — Veg Items (comma separated)
                </label>
                <input
                  value={dinnerDraft}
                  onChange={(e) => setDinnerDraft(e.target.value)}
                  placeholder="Paneer Butter Masala, 2 Roti, Rice, Raita"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-rose-700">
                  Dinner — Non-Veg Items (comma separated)
                </label>
                <input
                  value={dinnerNonVegDraft}
                  onChange={(e) => setDinnerNonVegDraft(e.target.value)}
                  placeholder="Butter Chicken, 2 Roti, Rice, Onion Salad"
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={savingMenu} className="btn-primary py-2 text-xs">
                <Save className="h-3.5 w-3.5" />
                <span>{savingMenu ? 'Saving...' : 'Save Menu'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Summary Strip + Bulk Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-4 gap-2 sm:flex sm:items-center sm:gap-2.5">
          <div className="rounded-xl bg-white px-3 py-2 text-center ring-1 ring-stone-200">
            <p className="text-sm font-bold text-stone-900">{logs.length}</p>
            <p className="text-[11px] text-stone-500">Total</p>
          </div>
          <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center ring-1 ring-emerald-200/70">
            <p className="text-sm font-bold text-emerald-700">{deliveredCount}</p>
            <p className="text-[11px] text-emerald-700">Delivered</p>
          </div>
          <div className="rounded-xl bg-rose-50 px-3 py-2 text-center ring-1 ring-rose-200/70">
            <p className="text-sm font-bold text-rose-700">{skippedCount}</p>
            <p className="text-[11px] text-rose-700">Skipped</p>
          </div>
          <div className="rounded-xl bg-amber-50 px-3 py-2 text-center ring-1 ring-amber-200/70">
            <p className="text-sm font-bold text-amber-700">{pendingCount}</p>
            <p className="text-[11px] text-amber-700">Pending</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleBulkDeliver}
          disabled={bulkDelivering || pendingCount === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {bulkDelivering ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CheckCheck className="h-4 w-4" />
          )}
          <span>
            Mark All Pending as Delivered{pendingCount > 0 ? ` (${pendingCount})` : ''}
          </span>
        </button>
      </div>

      {/* Dispatch Customer List */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-stone-900">
            {mealSlot} Dispatch Sheet • {formatReadableDate(date)}
          </h2>
          {extrasTotal > 0 && (
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
              Extras: ₹{extrasTotal}
            </span>
          )}
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-stone-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            <span>Syncing {mealSlot.toLowerCase()} dispatch sheet...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="py-14 text-center text-sm text-stone-500">
            No active customers subscribed to <strong>{mealSlot}</strong>.
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {logs.map((log) => {
              const customer = log.customerId || {};
              const isBusy = busyLogId === log._id;
              const rowExtras = log.extraItems || [];

              return (
                <li
                  key={log._id}
                  className={`flex flex-col gap-3 px-4 py-4 transition sm:px-5 lg:flex-row lg:items-center lg:justify-between ${
                    log.status === 'Delivered'
                      ? 'bg-emerald-50/30'
                      : log.status === 'Skipped'
                      ? 'bg-rose-50/30'
                      : 'bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-stone-900">{customer.name || 'Customer'}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          customer.mealPreference === 'Veg'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {customer.mealPreference}
                      </span>
                      {log.status !== 'Pending' && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            log.status === 'Delivered'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {log.status === 'Skipped' ? 'Skipped / Leave' : 'Delivered'}
                        </span>
                      )}
                      {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin text-stone-400" />}
                    </div>

                    <p className="truncate text-xs text-stone-500">{customer.address}</p>

                    {customer.dietaryNotes && (
                      <p className="inline-block rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        Note: {customer.dietaryNotes}
                      </p>
                    )}

                    {/* Added extra items */}
                    {rowExtras.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {rowExtras.map((extra, idx) => (
                          <span
                            key={`${extra.itemName}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-800 ring-1 ring-brand-200/70"
                          >
                            <span>
                              {extra.itemName} (₹{extra.price})
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRemoveExtra(log._id, idx)}
                              className="rounded-full p-0.5 text-brand-600 hover:bg-brand-100 hover:text-brand-900"
                              aria-label={`Remove ${extra.itemName}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* One-tap Action Buttons */}
                  <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusChange(log, 'Delivered')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        log.status === 'Delivered'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'border border-stone-200 bg-white text-stone-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Delivered</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStatusChange(log, 'Skipped')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        log.status === 'Skipped'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'border border-stone-200 bg-white text-stone-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700'
                      }`}
                    >
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span className="truncate">Skipped</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openExtraModal(log)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"
                    >
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>Extra</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Quick + Extra Modal */}
      {extraModalLog && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-stone-900">Add Extra Item</h2>
                <p className="text-xs text-stone-500">
                  {extraModalLog.customerId?.name} • {extraModalLog.mealType} ({date})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExtraModalLog(null)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="mb-4">
              <p className="mb-2 text-xs font-medium text-stone-500">Quick select</p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_EXTRAS.map((preset) => (
                  <button
                    key={preset.itemName}
                    type="button"
                    onClick={() => {
                      setExtraName(preset.itemName);
                      setExtraPrice(String(preset.price));
                    }}
                    className="rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-medium text-stone-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {preset.itemName} • ₹{preset.price}
                  </button>
                ))}
              </div>
            </div>

            {extraError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {extraError}
              </div>
            )}

            <form onSubmit={handleAddExtra} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">Item Name *</label>
                <input
                  required
                  value={extraName}
                  onChange={(e) => setExtraName(e.target.value)}
                  placeholder="e.g. Extra Roti (2 pcs)"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">Price (₹) *</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="1"
                  value={extraPrice}
                  onChange={(e) => setExtraPrice(e.target.value)}
                  placeholder="e.g. 20"
                  className="input-field"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtraModalLog(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingExtra} className="btn-primary">
                  {savingExtra ? 'Adding...' : 'Add Extra Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
