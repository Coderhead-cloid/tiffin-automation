import { useEffect, useState, useMemo } from 'react';
import {
  UtensilsCrossed,
  ReceiptIndianRupee,
  LogOut,
  Plus,
  Minus,
  Search,
  Trash2,
  QrCode,
  CheckCircle2,
  Loader2,
  X,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

const CATEGORIES = [
  'All',
  'Veg Main',
  'Non-Veg Main',
  'Rice & Biryani',
  'Breads',
  'Sides & Raita',
  'Drinks & Dessert',
];

function cartKey(itemId, portion) {
  return `${itemId}:${portion}`;
}

export default function PosBillingPage() {
  const { admin, logout } = useAuth();

  const [menuItems, setMenuItems] = useState([]);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  // Cart map: { "itemId:Half": { menuItemId, name, portion, unitPrice, quantity } }
  const [cart, setCart] = useState({});
  const [tableLabel, setTableLabel] = useState('Walk-in');

  // Checkout / Razorpay QR modal state
  const [finalizing, setFinalizing] = useState(false);
  const [qrModal, setQrModal] = useState(null); // { order, restaurantName, upiId, razorpayConfigured }
  const [markingPaid, setMarkingPaid] = useState(false);

  // Sign-out confirmation modal state
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  // Add Menu Item modal state
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('Veg Main');
  const [newItemIsVeg, setNewItemIsVeg] = useState(true);
  const [newItemHasHalfFull, setNewItemHasHalfFull] = useState(true);
  const [newItemPriceHalf, setNewItemPriceHalf] = useState('');
  const [newItemPriceFull, setNewItemPriceFull] = useState('');
  const [savingNewItem, setSavingNewItem] = useState(false);
  const [newItemError, setNewItemError] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/pos/menu')
      .then((res) => {
        if (active) setMenuItems(res.data.items || []);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Could not load restaurant menu.');
      })
      .finally(() => {
        if (active) setLoadingMenu(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = (msg) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 3500);
  };

  const getQty = (itemId, portion) => cart[cartKey(itemId, portion)]?.quantity || 0;

  const updateQty = (item, portion, delta) => {
    const unitPrice = portion === 'Half' ? item.priceHalf : item.priceFull;
    const key = cartKey(item._id, portion);

    setCart((prev) => {
      const current = prev[key]?.quantity || 0;
      const next = current + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      }
      return {
        ...prev,
        [key]: {
          menuItemId: item._id,
          name: item.name,
          portion,
          unitPrice,
          quantity: next,
        },
      };
    });
  };

  const cartItems = useMemo(() => Object.values(cart), [cart]);
  const totalAmount = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0),
    [cartItems]
  );
  const totalCount = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.quantity, 0),
    [cartItems]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      const matchesCat = category === 'All' || item.category === category;
      const matchesSearch = !q || item.name.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [menuItems, search, category]);

  const handleFinalizeBill = async () => {
    if (cartItems.length === 0) return;
    setFinalizing(true);
    setError('');
    try {
      const res = await api.post('/pos/orders', {
        tableLabel: tableLabel.trim() || 'Walk-in',
        items: cartItems,
      });
      setQrModal(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not finalize bill.');
    } finally {
      setFinalizing(false);
    }
  };

  const handleMarkOrderPaid = async () => {
    if (!qrModal?.order?._id) return;
    setMarkingPaid(true);
    setError('');
    try {
      const res = await api.patch(`/pos/orders/${qrModal.order._id}/pay`);
      setQrModal((prev) => ({ ...prev, order: res.data.order }));
      showToast(res.data.message || 'Payment confirmed!');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not mark order as paid.');
    } finally {
      setMarkingPaid(false);
    }
  };

  const handleNewBill = () => {
    setCart({});
    setTableLabel('Walk-in');
    setQrModal(null);
  };

  const handleAddMenuItem = async (e) => {
    e.preventDefault();
    setSavingNewItem(true);
    setNewItemError('');
    try {
      const res = await api.post('/pos/menu', {
        name: newItemName,
        category: newItemCategory,
        isVeg: newItemIsVeg,
        hasHalfFull: newItemHasHalfFull,
        priceHalf: newItemHasHalfFull ? Number(newItemPriceHalf) : null,
        priceFull: Number(newItemPriceFull),
      });
      setMenuItems((prev) => [...prev, res.data.item].sort((a, b) => a.name.localeCompare(b.name)));
      setAddItemOpen(false);
      setNewItemName('');
      setNewItemPriceHalf('');
      setNewItemPriceFull('');
      showToast(res.data.message || 'New item added to menu!');
    } catch (err) {
      setNewItemError(err.response?.data?.message || 'Could not add menu item.');
    } finally {
      setSavingNewItem(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* Left Sidebar — ONLY Billing + Sign Out on the LEFT side */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-stone-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-stone-100 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-stone-900">
              TiffinDesk
            </p>
            <p className="truncate text-[11px] font-medium text-stone-500">Staff Billing</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4">
          <div className="flex items-center gap-3 rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm font-semibold text-brand-700 ring-1 ring-brand-200/70">
            <ReceiptIndianRupee className="h-4 w-4 shrink-0" />
            <span>Billing</span>
          </div>
        </nav>

        <div className="border-t border-stone-100 p-4">
          <div className="mb-3 flex items-center gap-2.5 rounded-xl bg-stone-50 p-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold uppercase text-brand-700">
              {(admin?.username || 'S').charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">
                {admin?.username || 'Staff'}
              </p>
              <p className="truncate text-[11px] text-stone-500 capitalize">
                {admin?.role || 'employee'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmSignOut(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        {/* Top Bar (with left-side Sign Out on mobile/tablet) */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-stone-200/80 bg-white/95 px-4 backdrop-blur lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
            <div>
              <h1 className="text-base font-semibold text-stone-900 lg:text-lg">
                Restaurant Billing
              </h1>
              <p className="hidden text-xs text-stone-500 sm:block">
                Select Half / Full quantities and finalize to show Razorpay QR
              </p>
            </div>
          </div>

          <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 ring-1 ring-brand-200/70">
            {totalCount} item(s) • ₹{totalAmount.toLocaleString('en-IN')}
          </span>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {notice && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            {/* LEFT: Restaurant Menu Items */}
            <section className="space-y-4 xl:col-span-8">
              {/* Search & Category Filters */}
              <div className="card space-y-3 p-4">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search dishes (e.g. Dal Makhani, Paneer, Naan)..."
                      className="input-field pl-10"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewItemError('');
                      setAddItemOpen(true);
                    }}
                    className="btn-primary shrink-0 py-2.5"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Item</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        category === cat
                          ? 'bg-brand-600 text-white shadow-sm'
                          : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Menu Grid */}
              {loadingMenu ? (
                <div className="card flex items-center justify-center gap-2 py-16 text-sm text-stone-500">
                  <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
                  <span>Loading menu items...</span>
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="card py-14 text-center text-sm text-stone-500">
                  No matching items found.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {filteredItems.map((item) => {
                    const halfQty = item.hasHalfFull ? getQty(item._id, 'Half') : 0;
                    const fullQty = getQty(item._id, item.hasHalfFull ? 'Full' : 'Regular');
                    const isSelected = halfQty > 0 || fullQty > 0;

                    return (
                      <div
                        key={item._id}
                        className={`card flex flex-col justify-between gap-3 p-4 transition ${
                          isSelected ? 'border-brand-300 ring-1 ring-brand-200/80' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                                item.isVeg ? 'bg-emerald-600' : 'bg-rose-600'
                              }`}
                              title={item.isVeg ? 'Veg' : 'Non-Veg'}
                            />
                            <div>
                              <p className="font-semibold text-stone-900">{item.name}</p>
                              <p className="text-[11px] text-stone-500">{item.category}</p>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2 border-t border-stone-100 pt-2.5">
                          {/* Half Portion Row */}
                          {item.hasHalfFull && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium text-stone-600">
                                Half{' '}
                                <strong className="text-stone-900">₹{item.priceHalf}</strong>
                              </span>
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={halfQty === 0}
                                  onClick={() => updateQty(item, 'Half', -1)}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-35"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-6 text-center text-sm font-bold text-stone-900">
                                  {halfQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => updateQty(item, 'Half', 1)}
                                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white hover:bg-brand-700"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Full / Regular Portion Row */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-stone-600">
                              {item.hasHalfFull ? 'Full' : 'Price'}{' '}
                              <strong className="text-stone-900">₹{item.priceFull}</strong>
                            </span>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={fullQty === 0}
                                onClick={() =>
                                  updateQty(item, item.hasHalfFull ? 'Full' : 'Regular', -1)
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-35"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-6 text-center text-sm font-bold text-stone-900">
                                {fullQty}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateQty(item, item.hasHalfFull ? 'Full' : 'Regular', 1)
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white hover:bg-brand-700"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* RIGHT: Live Bill Summary */}
            <aside className="xl:col-span-4">
              <div className="card sticky top-20 flex flex-col overflow-hidden">
                <div className="border-b border-stone-100 px-5 py-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-stone-900">Current Bill</h2>
                    {cartItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCart({})}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="mt-3">
                    <label className="mb-1 block text-[11px] font-medium text-stone-500">
                      Table / Customer Name
                    </label>
                    <input
                      value={tableLabel}
                      onChange={(e) => setTableLabel(e.target.value)}
                      placeholder="Walk-in / Table 1"
                      className="input-field py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="max-h-[45vh] flex-1 overflow-y-auto px-5 py-3">
                  {cartItems.length === 0 ? (
                    <div className="py-10 text-center text-sm text-stone-400">
                      Tap <strong>+</strong> on any dish to add it to the bill.
                    </div>
                  ) : (
                    <ul className="divide-y divide-stone-100">
                      {cartItems.map((line) => (
                        <li
                          key={cartKey(line.menuItemId, line.portion)}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium text-stone-900">{line.name}</p>
                            <p className="text-xs text-stone-500">
                              {line.portion} • ₹{line.unitPrice} × {line.quantity}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-stone-900">
                              ₹{(line.unitPrice * line.quantity).toLocaleString('en-IN')}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateQty(
                                  {
                                    _id: line.menuItemId,
                                    name: line.name,
                                    priceHalf: line.unitPrice,
                                    priceFull: line.unitPrice,
                                  },
                                  line.portion,
                                  -1
                                )
                              }
                              className="rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                              title="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-stone-100 bg-stone-50/70 p-5 space-y-3">
                  <div className="flex items-center justify-between text-sm text-stone-600">
                    <span>Items</span>
                    <span className="font-medium text-stone-900">{totalCount}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-stone-900">Total Amount</span>
                    <span className="text-2xl font-bold text-brand-700">
                      ₹{totalAmount.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={cartItems.length === 0 || finalizing}
                    onClick={handleFinalizeBill}
                    className="btn-primary w-full py-3 text-sm"
                  >
                    {finalizing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <QrCode className="h-4 w-4" />
                    )}
                    <span>
                      {finalizing ? 'Generating Razorpay QR...' : 'Finalize & Show Razorpay QR'}
                    </span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        </main>
      </div>

      {/* Add New Menu Item Modal */}
      {addItemOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-stone-900">Add New Menu Item</h2>
              <button
                type="button"
                onClick={() => setAddItemOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {newItemError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {newItemError}
              </div>
            )}

            <form onSubmit={handleAddMenuItem} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Item Name *
                </label>
                <input
                  required
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="e.g. Malai Kofta"
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Category</label>
                  <select
                    value={newItemCategory}
                    onChange={(e) => setNewItemCategory(e.target.value)}
                    className="input-field"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Type</label>
                  <select
                    value={newItemIsVeg ? 'veg' : 'nonveg'}
                    onChange={(e) => setNewItemIsVeg(e.target.value === 'veg')}
                    className="input-field"
                  >
                    <option value="veg">Veg</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={newItemHasHalfFull}
                  onChange={(e) => setNewItemHasHalfFull(e.target.checked)}
                  className="h-4 w-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                />
                <span>Has Half &amp; Full portions</span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                {newItemHasHalfFull && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-700">
                      Half Price (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={newItemPriceHalf}
                      onChange={(e) => setNewItemPriceHalf(e.target.value)}
                      placeholder="140"
                      className="input-field"
                    />
                  </div>
                )}
                <div className={newItemHasHalfFull ? '' : 'col-span-2'}>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    {newItemHasHalfFull ? 'Full Price (₹) *' : 'Price (₹) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={newItemPriceFull}
                    onChange={(e) => setNewItemPriceFull(e.target.value)}
                    placeholder="240"
                    className="input-field"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddItemOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingNewItem} className="btn-primary">
                  {savingNewItem ? 'Adding...' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sign Out Confirmation Modal */}
      {confirmSignOut && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-stone-900">Confirm Sign Out</h2>
            <p className="mt-2 text-sm text-stone-600">
              Do you want to confirm sign out?
            </p>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSignOut(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
              >
                <LogOut className="h-4 w-4" />
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Razorpay QR Payment Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-stone-900">
                  {qrModal.order?.paymentStatus === 'Paid'
                    ? 'Payment Received'
                    : 'Scan to Pay (Razorpay QR)'}
                </h2>
                <p className="text-xs text-stone-500">
                  {qrModal.order?.orderNumber} • {qrModal.order?.tableLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {qrModal.order?.paymentStatus === 'Paid' ? (
              <div className="py-6 text-center">
                <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-9 w-9" />
                </div>
                <p className="text-2xl font-bold text-stone-900">
                  ₹{qrModal.order.totalAmount.toLocaleString('en-IN')}
                </p>
                <p className="mt-1 text-sm font-medium text-emerald-700">Paid successfully!</p>
              </div>
            ) : (
              <div className="flex flex-col items-center text-center">
                <span className="mb-3 rounded-full bg-sky-50 px-3 py-1 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200/70">
                  {qrModal.order?.paymentProvider === 'razorpay'
                    ? 'Powered by Razorpay'
                    : 'UPI QR (Add Razorpay keys for live gateway)'}
                </span>

                <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm">
                  <img
                    src={qrModal.order?.qrImageUrl}
                    alt="Payment QR Code"
                    className="h-56 w-56 object-contain"
                  />
                </div>

                <p className="mt-4 text-2xl font-bold text-stone-900">
                  ₹{qrModal.order?.totalAmount.toLocaleString('en-IN')}
                </p>
                <p className="mt-1 text-[11px] text-stone-400">
                  Google Pay • PhonePe • Paytm • BHIM
                </p>
              </div>
            )}

            <div className="mt-5 flex gap-2">
              {qrModal.order?.paymentStatus !== 'Paid' ? (
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={handleMarkOrderPaid}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {markingPaid ? 'Updating...' : 'Mark Paid'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleNewBill}
                  className="btn-primary flex-1 py-2.5"
                >
                  New Bill
                </button>
              )}
              <button
                type="button"
                onClick={handleNewBill}
                className="btn-secondary py-2.5"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
