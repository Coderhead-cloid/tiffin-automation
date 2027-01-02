import { useEffect, useState, useCallback, useRef } from 'react';
import {
  ChefHat,
  Volume2,
  VolumeX,
  Clock,
  CheckCircle2,
  Flame,
  AlertTriangle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import api from '../api/client';

const SPICE_BADGES = {
  Mild: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  Medium: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  Spicy: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  'Extra Spicy': 'bg-red-500/20 text-red-300 border-red-500/40',
};

function playKitchenChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const tone = (freq, offset, dur) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.28, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    };
    tone(587.33, 0, 0.25);
    tone(880, 0.16, 0.45);
    setTimeout(() => ctx.close().catch(() => {}), 900);
  } catch {
    // Autoplay blocked until first user interaction
  }
}

function formatElapsed(createdAt, nowMs) {
  const diffSec = Math.max(0, Math.floor((nowMs - new Date(createdAt).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ${min % 60}m ago`;
}

export default function KitchenKdsPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showServed, setShowServed] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const knownOrderIdsRef = useRef(null);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await api.get('/table-orders/kitchen/active');
      const nextOrders = res.data.orders || [];

      if (knownOrderIdsRef.current !== null) {
        const hasNew = nextOrders.some(
          (o) => o.status === 'RECEIVED' && !knownOrderIdsRef.current.has(o.orderId)
        );
        if (hasNew && soundRef.current) {
          playKitchenChime();
        }
      }
      knownOrderIdsRef.current = new Set(nextOrders.map((o) => o.orderId));
      setOrders(nextOrders);
    } finally {
      setLoading(false);
    }
  }, []);

  // Poll every 3 seconds — reliable on Vercel Serverless without a separate Socket server
  useEffect(() => {
    fetchOrders();
    const timer = setInterval(fetchOrders, 3000);
    return () => clearInterval(timer);
  }, [fetchOrders]);

  const updateStatus = async (orderId, nextStatus) => {
    setBusyId(orderId);
    try {
      const res = await api.patch(`/table-orders/${encodeURIComponent(orderId)}/status`, {
        status: nextStatus,
      });
      setOrders((prev) => prev.map((o) => (o.orderId === orderId ? res.data.order : o)));
    } finally {
      setBusyId(null);
    }
  };

  const receivedOrders = orders.filter((o) => o.status === 'RECEIVED');
  const preparingOrders = orders.filter((o) => o.status === 'PREPARING');
  const readyOrders = orders.filter((o) => o.status === 'READY');
  const servedOrders = orders.filter((o) => o.status === 'SERVED');

  const renderTicket = (order, nextStatus, ctaLabel, ctaColor) => (
    <article
      key={order.orderId}
      className="flex flex-col rounded-2xl border border-stone-800 bg-stone-900 p-4 shadow-lg"
    >
      <div className="mb-3 flex items-start justify-between gap-2 border-b border-stone-800 pb-3">
        <div>
          <p className="text-xl font-extrabold tracking-tight text-white">#{order.orderId}</p>
          <span className="mt-1 inline-flex rounded-md bg-brand-600 px-2.5 py-0.5 text-xs font-extrabold text-white">
            Table {order.tableNumber}
          </span>
        </div>
        <div className="flex items-center gap-1 text-xs font-semibold text-stone-400">
          <Clock className="h-3.5 w-3.5" />
          <span>{formatElapsed(order.createdAt, nowMs)}</span>
        </div>
      </div>

      <ul className="mb-4 flex-1 space-y-2.5">
        {order.items.map((item, idx) => (
          <li key={`${item.name}-${idx}`} className="rounded-xl bg-stone-950/70 p-2.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-stone-800 text-sm font-extrabold text-orange-400">
                {item.quantity}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-stone-100">
                  {item.name}{' '}
                  {item.portion && item.portion !== 'Regular' && (
                    <span className="text-xs font-normal text-stone-400">({item.portion})</span>
                  )}
                </p>
                {item.spiceLevel && item.spiceLevel !== 'None' && (
                  <span
                    className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                      SPICE_BADGES[item.spiceLevel] || 'bg-stone-800 text-stone-300'
                    }`}
                  >
                    <Flame className="h-3 w-3" />
                    {item.spiceLevel}
                  </span>
                )}
                {item.customInstructions && (
                  <div className="mt-1.5 flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span>{item.customInstructions}</span>
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      {order.orderNote && (
        <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <strong className="text-amber-400">Note:</strong> {order.orderNote}
        </div>
      )}

      {nextStatus && (
        <button
          type="button"
          disabled={busyId === order.orderId}
          onClick={() => updateStatus(order.orderId, nextStatus)}
          className={`w-full rounded-xl py-2.5 text-sm font-extrabold text-white transition disabled:opacity-50 ${ctaColor}`}
        >
          {busyId === order.orderId ? 'Updating...' : ctaLabel}
        </button>
      )}
    </article>
  );

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 bg-stone-900/95 px-5 py-3.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
            <ChefHat className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-white">
              Tiffin Box — Kitchen Display
            </h1>
            <p className="text-xs text-stone-400">
              {receivedOrders.length + preparingOrders.length + readyOrders.length} active orders •
              Auto-syncs every 3s
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchOrders}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-700 bg-stone-800 px-3 py-2 text-xs font-bold text-stone-300 hover:bg-stone-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>

          <button
            type="button"
            onClick={() => setShowServed((s) => !s)}
            className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
              showServed
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-stone-700 bg-stone-800 text-stone-300 hover:bg-stone-700'
            }`}
          >
            Completed ({servedOrders.length})
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playKitchenChime();
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              soundEnabled
                ? 'border-brand-500/60 bg-brand-600/20 text-brand-300'
                : 'border-stone-700 bg-stone-800 text-stone-400'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>
        </div>
      </header>

      <main className="p-5">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-stone-400">
            <Loader2 className="h-5 w-5 animate-spin text-brand-500" />
            <span>Loading kitchen orders...</span>
          </div>
        ) : showServed ? (
          <section className="space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Completed Today ({servedOrders.length})
            </h2>
            {servedOrders.length === 0 ? (
              <p className="rounded-2xl border border-stone-800 bg-stone-900 py-14 text-center text-sm text-stone-500">
                No completed orders yet today.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                {servedOrders.map((order) => renderTicket(order, null, '', ''))}
              </div>
            )}
          </section>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <section className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-orange-500/15 px-4 py-2.5 ring-1 ring-orange-500/30">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-orange-400">
                  New Orders
                </h2>
                <span className="rounded-full bg-orange-500 px-2.5 py-0.5 text-xs font-extrabold text-white">
                  {receivedOrders.length}
                </span>
              </div>
              {receivedOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-800 py-12 text-center text-xs text-stone-500">
                  Waiting for new table orders...
                </div>
              ) : (
                receivedOrders.map((order) =>
                  renderTicket(order, 'PREPARING', 'Start Preparing →', 'bg-orange-600 hover:bg-orange-500')
                )
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-amber-500/15 px-4 py-2.5 ring-1 ring-amber-500/30">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-amber-400">
                  Preparing
                </h2>
                <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-extrabold text-stone-950">
                  {preparingOrders.length}
                </span>
              </div>
              {preparingOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-800 py-12 text-center text-xs text-stone-500">
                  Nothing cooking right now.
                </div>
              ) : (
                preparingOrders.map((order) =>
                  renderTicket(order, 'READY', 'Mark Ready →', 'bg-amber-500 text-stone-950 hover:bg-amber-400')
                )
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-emerald-500/15 px-4 py-2.5 ring-1 ring-emerald-500/30">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-emerald-400">
                  Ready to Serve
                </h2>
                <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-extrabold text-white">
                  {readyOrders.length}
                </span>
              </div>
              {readyOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-800 py-12 text-center text-xs text-stone-500">
                  No orders waiting for pickup.
                </div>
              ) : (
                readyOrders.map((order) =>
                  renderTicket(order, 'SERVED', 'Mark Served ✓', 'bg-emerald-600 hover:bg-emerald-500')
                )
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
