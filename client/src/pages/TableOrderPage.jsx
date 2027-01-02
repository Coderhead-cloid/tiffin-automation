import { useEffect, useState, useMemo, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  UtensilsCrossed,
  Search,
  ShoppingBag,
  Plus,
  Minus,
  X,
  Flame,
  CheckCircle2,
  ChefHat,
  BellRing,
  Utensils,
  Loader2,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import api from '../api/client';

const SPICE_OPTIONS = ['Mild', 'Medium', 'Spicy', 'Extra Spicy'];

const SPICE_STYLES = {
  Mild: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  Medium: 'bg-amber-50 text-amber-700 ring-amber-200',
  Spicy: 'bg-orange-50 text-orange-700 ring-orange-200',
  'Extra Spicy': 'bg-red-50 text-red-700 ring-red-200',
};

const TRACKER_STEPS = [
  { key: 'RECEIVED', label: 'Order Received', sub: 'Sent straight to the kitchen', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing in Kitchen', sub: 'Chef is cooking your meal fresh', icon: ChefHat },
  { key: 'READY', label: 'Ready to Serve', sub: 'On the way to your table', icon: BellRing },
  { key: 'SERVED', label: 'Served', sub: 'Enjoy your delicious meal!', icon: Utensils },
];

export default function TableOrderPage() {
  const { tableNumber } = useParams();
  const storageKey = `tiffin_box_active_order_table_${tableNumber}`;

  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState(['All']);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');

  // Customize Modal
  const [customItem, setCustomItem] = useState(null);
  const [portion, setPortion] = useState('Full');
  const [spiceLevel, setSpiceLevel] = useState('Medium');
  const [customInstructions, setCustomInstructions] = useState('');
  const [customQty, setCustomQty] = useState(1);

  // Cart Drawer
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [orderNote, setOrderNote] = useState('');
  const [placing, setPlacing] = useState(false);

  // Active Order Tracker
  const [activeOrder, setActiveOrder] = useState(null);
  const [viewMode, setViewMode] = useState('menu');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/table-orders/menu')
      .then((res) => {
        if (!active) return;
        setItems(res.data.items || []);
        setCategories(['All', ...(res.data.categories || [])]);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Could not load menu.');
      })
      .finally(() => {
        if (active) setLoadingMenu(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOrderById = useCallback(
    async (orderId) => {
      try {
        const res = await api.get(`/table-orders/${encodeURIComponent(orderId)}`);
        if (res.data.order) {
          setActiveOrder(res.data.order);
        }
      } catch {
        localStorage.removeItem(storageKey);
        setActiveOrder(null);
        setViewMode('menu');
      }
    },
    [storageKey]
  );

  // Restore saved order on reload/NFC rescan
  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    if (!saved) return;
    fetchOrderById(saved).then(() => setViewMode('tracker'));
  }, [storageKey, fetchOrderById]);

  // Live auto-refresh every 3 seconds while tracking an active order (works on Vercel serverless)
  useEffect(() => {
    if (!activeOrder?.orderId || activeOrder.status === 'SERVED') return;
    const timer = setInterval(() => {
      fetchOrderById(activeOrder.orderId);
    }, 3000);
    return () => clearInterval(timer);
  }, [activeOrder?.orderId, activeOrder?.status, fetchOrderById]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCat = category === 'All' || item.category === category;
      const matchesSearch = !q || item.name.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [items, category, search]);

  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const cartTotal = cart.reduce((sum, line) => sum + line.price * line.quantity, 0);

  const openCustomize = (item) => {
    const supportsSpice = !['Drinks & Dessert'].includes(item.category);
    setCustomItem(item);
    setPortion(item.hasHalfFull ? 'Full' : 'Regular');
    setSpiceLevel(supportsSpice ? 'Medium' : 'None');
    setCustomInstructions('');
    setCustomQty(1);
  };

  const selectedUnitPrice = customItem
    ? customItem.hasHalfFull && portion === 'Half'
      ? customItem.priceHalf
      : customItem.priceFull
    : 0;

  const addToCart = () => {
    if (!customItem) return;
    const supportsSpice = !['Drinks & Dessert'].includes(customItem.category);
    const resolvedPortion = customItem.hasHalfFull ? portion : 'Regular';
    const entry = {
      key: `${customItem._id}-${resolvedPortion}-${spiceLevel}-${customInstructions.trim()}`,
      menuItemId: customItem._id,
      name: customItem.name,
      portion: resolvedPortion,
      price: selectedUnitPrice,
      quantity: customQty,
      spiceLevel: supportsSpice ? spiceLevel : 'None',
      customInstructions: customInstructions.trim(),
    };

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.key === entry.key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + entry.quantity };
        return next;
      }
      return [...prev, entry];
    });
    setCustomItem(null);
  };

  const updateCartQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((item) => (item.key === key ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0)
    );
  };

  const handlePlaceOrder = async () => {
    if (cart.length === 0) return;
    setPlacing(true);
    setError('');
    try {
      const res = await api.post('/table-orders', {
        tableNumber,
        orderNote: orderNote.trim(),
        items: cart.map(
          ({ menuItemId, portion: p, quantity, spiceLevel: sl, customInstructions: ci }) => ({
            menuItemId,
            portion: p,
            quantity,
            spiceLevel: sl,
            customInstructions: ci,
          })
        ),
      });
      setActiveOrder(res.data.order);
      localStorage.setItem(storageKey, res.data.order.orderId);
      setCart([]);
      setOrderNote('');
      setCartOpen(false);
      setViewMode('tracker');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not place order.');
    } finally {
      setPlacing(false);
    }
  };

  const currentStepIdx = activeOrder
    ? TRACKER_STEPS.findIndex((s) => s.key === activeOrder.status)
    : -1;

  return (
    <div className="min-h-screen bg-stone-50 pb-28 text-stone-900">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-extrabold leading-tight text-stone-900">Tiffin Box</p>
              <p className="text-[11px] font-semibold text-brand-600">Table #{tableNumber}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeOrder && (
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'tracker' ? 'menu' : 'tracker'))}
                className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
              >
                {viewMode === 'tracker' ? 'View Menu' : `Track #${activeOrder.orderId}`}
              </button>
            )}
            <span className="rounded-full bg-stone-900 px-3 py-1 text-xs font-bold text-white">
              T-{tableNumber}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-4">
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {viewMode === 'tracker' && activeOrder ? (
          <div className="space-y-5">
            <section className="rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Your Order ID
              </p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight text-brand-600">
                #{activeOrder.orderId}
              </p>
              <p className="mt-1 text-sm font-medium text-stone-600">
                Table #{activeOrder.tableNumber} • Total ₹{activeOrder.totalAmount}
              </p>
              <span
                className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold ${
                  activeOrder.status === 'SERVED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : activeOrder.status === 'READY'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-brand-50 text-brand-700'
                }`}
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
                Live Status: {activeOrder.status}
              </span>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <h2 className="mb-5 text-sm font-bold uppercase tracking-wide text-stone-500">
                Order Progress
              </h2>
              <ol className="space-y-5">
                {TRACKER_STEPS.map((step, idx) => {
                  const done = idx <= currentStepIdx;
                  const active = idx === currentStepIdx;
                  const Icon = step.icon;

                  return (
                    <li key={step.key} className="relative flex items-start gap-4">
                      {idx < TRACKER_STEPS.length - 1 && (
                        <span
                          className={`absolute left-5 top-10 h-7 w-0.5 transition-colors ${
                            idx < currentStepIdx ? 'bg-emerald-500' : 'bg-stone-200'
                          }`}
                        />
                      )}
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                          done
                            ? active
                              ? 'bg-brand-600 text-white shadow-md shadow-brand-500/30 ring-4 ring-brand-100'
                              : 'bg-emerald-600 text-white'
                            : 'bg-stone-100 text-stone-400'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="pt-0.5">
                        <p className={`text-sm font-bold ${done ? 'text-stone-900' : 'text-stone-400'}`}>
                          {step.label}
                        </p>
                        <p className={`text-xs ${done ? 'text-stone-500' : 'text-stone-400'}`}>
                          {step.sub}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>

            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-stone-500">
                Items Ordered
              </h2>
              <ul className="divide-y divide-stone-100">
                {activeOrder.items.map((item, idx) => (
                  <li key={`${item.name}-${idx}`} className="py-2.5 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-stone-900">
                          {item.quantity} × {item.name}{' '}
                          {item.portion !== 'Regular' && (
                            <span className="text-xs font-normal text-stone-500">({item.portion})</span>
                          )}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {item.spiceLevel && item.spiceLevel !== 'None' && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                                SPICE_STYLES[item.spiceLevel] || ''
                              }`}
                            >
                              {item.spiceLevel}
                            </span>
                          )}
                          {item.customInstructions && (
                            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              &ldquo;{item.customInstructions}&rdquo;
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-bold text-stone-900">
                        ₹{item.price * item.quantity}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {activeOrder.orderNote && (
                <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  <strong>Kitchen Note:</strong> {activeOrder.orderNote}
                </p>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="text-sm font-bold text-stone-900">Total Bill</span>
                <span className="text-lg font-extrabold text-brand-600">
                  ₹{activeOrder.totalAmount}
                </span>
              </div>
            </section>

            <button
              type="button"
              onClick={() => setViewMode('menu')}
              className="w-full rounded-2xl bg-stone-900 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-stone-800"
            >
              Order More Items
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Paneer, Dal Makhani, Naan..."
                className="input-field pl-10"
              />
            </div>

            <div className="flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                    category === cat
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {loadingMenu ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-stone-500">
                <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
                <span>Loading menu...</span>
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="card py-14 text-center text-sm text-stone-500">No dishes found.</div>
            ) : (
              <div className="space-y-3">
                {filteredItems.map((item) => (
                  <div
                    key={item._id}
                    className="flex items-start justify-between gap-4 rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
                            item.isVeg ? 'border-emerald-600' : 'border-rose-600'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              item.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                            }`}
                          />
                        </span>
                        <h3 className="truncate text-sm font-bold text-stone-900">{item.name}</h3>
                      </div>
                      <p className="mt-1 text-xs text-stone-500">{item.category}</p>
                      <div className="mt-2 flex items-center gap-2 text-sm font-extrabold text-stone-900">
                        {item.hasHalfFull && item.priceHalf != null ? (
                          <span>
                            Half ₹{item.priceHalf} <span className="text-stone-300">|</span> Full ₹{item.priceFull}
                          </span>
                        ) : (
                          <span>₹{item.priceFull}</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCustomize(item)}
                      className="shrink-0 rounded-xl border border-brand-200 bg-brand-50 px-3.5 py-2 text-xs font-bold text-brand-700 transition hover:bg-brand-600 hover:text-white"
                    >
                      + Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {cartCount > 0 && viewMode === 'menu' && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl bg-brand-600 px-5 py-3.5 text-white shadow-xl shadow-brand-600/30 hover:bg-brand-700"
          >
            <div className="flex items-center gap-2.5 text-sm font-bold">
              <ShoppingBag className="h-5 w-5" />
              <span>
                {cartCount} item{cartCount > 1 ? 's' : ''} • ₹{cartTotal}
              </span>
            </div>
            <span className="text-sm font-extrabold">View Cart →</span>
          </button>
        </div>
      )}

      {customItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-stone-900">{customItem.name}</h2>
                <p className="text-sm font-semibold text-brand-600">₹{selectedUnitPrice}</p>
              </div>
              <button
                type="button"
                onClick={() => setCustomItem(null)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {customItem.hasHalfFull && (
              <div className="mb-4">
                <label className="mb-2 block text-xs font-bold uppercase tracking-wide text-stone-600">
                  Portion
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {['Half', 'Full'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPortion(p)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        portion === p
                          ? 'border-brand-500 bg-brand-50 text-brand-700'
                          : 'border-stone-200 bg-white text-stone-600'
                      }`}
                    >
                      {p} • ₹{p === 'Half' ? customItem.priceHalf : customItem.priceFull}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!['Drinks & Dessert'].includes(customItem.category) && (
              <div className="mb-4">
                <label className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-stone-600">
                  <Flame className="h-3.5 w-3.5 text-orange-500" />
                  Spice Level
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {SPICE_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSpiceLevel(opt)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        spiceLevel === opt
                          ? `${SPICE_STYLES[opt]} border-transparent ring-2`
                          : 'border-stone-200 bg-white text-stone-600'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-4">
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-stone-600">
                Custom Instructions (Optional)
              </label>
              <input
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder="e.g. No onion, less oil, extra chutney"
                className="input-field"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200 p-1">
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-stone-100"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-6 text-center text-sm font-bold">{customQty}</span>
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => q + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={addToCart}
                className="btn-primary flex-1 py-3"
              >
                Add to Cart • ₹{selectedUnitPrice * customQty}
              </button>
            </div>
          </div>
        </div>
      )}

      {cartOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 sm:items-center sm:p-4">
          <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
              <h2 className="text-base font-bold text-stone-900">Your Cart • Table #{tableNumber}</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              <ul className="divide-y divide-stone-100">
                {cart.map((line) => (
                  <li key={line.key} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-stone-900">
                        {line.name}{' '}
                        {line.portion !== 'Regular' && (
                          <span className="text-xs font-normal text-stone-500">({line.portion})</span>
                        )}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {line.spiceLevel && line.spiceLevel !== 'None' && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${
                              SPICE_STYLES[line.spiceLevel] || ''
                            }`}
                          >
                            {line.spiceLevel}
                          </span>
                        )}
                        {line.customInstructions && (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            {line.customInstructions}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-semibold text-stone-600">
                        ₹{line.price} × {line.quantity} = ₹{line.price * line.quantity}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-lg border border-stone-200 p-0.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.key, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded hover:bg-stone-100"
                      >
                        {line.quantity === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="w-5 text-center text-xs font-bold">{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(line.key, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded bg-brand-600 text-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-3">
                <label className="mb-1 block text-xs font-semibold text-stone-600">
                  Overall Kitchen Note (Optional)
                </label>
                <input
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="e.g. Serve starters first"
                  className="input-field py-2 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-stone-100 bg-stone-50 p-5">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-bold text-stone-700">Total Bill</span>
                <span className="text-xl font-extrabold text-stone-900">₹{cartTotal}</span>
              </div>
              <button
                type="button"
                disabled={placing || cart.length === 0}
                onClick={handlePlaceOrder}
                className="btn-primary w-full py-3.5"
              >
                {placing && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{placing ? 'Sending to Kitchen...' : 'Place Order'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
