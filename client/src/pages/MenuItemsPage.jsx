import { useEffect, useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  UtensilsCrossed,
} from 'lucide-react';
import api from '../api/client';

const CATEGORIES = [
  'Veg Main',
  'Non-Veg Main',
  'Rice & Biryani',
  'Breads',
  'Sides & Raita',
  'Drinks & Dessert',
];

const EMPTY_FORM = {
  name: '',
  category: 'Veg Main',
  isVeg: true,
  hasHalfFull: true,
  priceHalf: '',
  priceFull: '',
};

export default function MenuItemsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [vegFilter, setVegFilter] = useState('All'); // 'All' | 'Veg' | 'Non-Veg'

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [deletingId, setDeletingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const showToast = (msg) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 3000);
  };

  useEffect(() => {
    let active = true;
    api
      .get('/pos/menu')
      .then((res) => {
        if (active) setItems(res.data.items || []);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Could not load menu items.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCat = categoryFilter === 'All' || item.category === categoryFilter;
      const matchesVeg =
        vegFilter === 'All' || (vegFilter === 'Veg' ? item.isVeg : !item.isVeg);
      const matchesSearch = !q || item.name.toLowerCase().includes(q);
      return matchesCat && matchesVeg && matchesSearch;
    });
  }, [items, search, categoryFilter, vegFilter]);

  const openAddModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingId(item._id);
    setForm({
      name: item.name || '',
      category: item.category || 'Veg Main',
      isVeg: Boolean(item.isVeg),
      hasHalfFull: Boolean(item.hasHalfFull),
      priceHalf: item.priceHalf ?? '',
      priceFull: item.priceFull ?? '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        isVeg: form.isVeg,
        hasHalfFull: form.hasHalfFull,
        priceHalf: form.hasHalfFull ? Number(form.priceHalf) : null,
        priceFull: Number(form.priceFull),
      };

      if (editingId) {
        const res = await api.put(`/pos/menu/${editingId}`, payload);
        setItems((prev) =>
          prev
            .map((it) => (it._id === editingId ? res.data.item : it))
            .sort((a, b) => a.name.localeCompare(b.name))
        );
        showToast(res.data.message || 'Menu item updated.');
      } else {
        const res = await api.post('/pos/menu', payload);
        setItems((prev) =>
          [...prev, res.data.item].sort((a, b) => a.name.localeCompare(b.name))
        );
        showToast(res.data.message || 'Menu item added.');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not save menu item.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Remove "${item.name}" from the restaurant menu?`)) return;
    setDeletingId(item._id);
    setError('');
    try {
      const res = await api.delete(`/pos/menu/${item._id}`);
      setItems((prev) => prev.filter((it) => it._id !== item._id));
      showToast(res.data.message || `"${item.name}" removed.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove item.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-5">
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

      {/* Search, Filters & Add Button */}
      <div className="card space-y-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food items..."
              className="input-field pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="input-field w-44"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by veg or non-veg"
              value={vegFilter}
              onChange={(e) => setVegFilter(e.target.value)}
              className="input-field w-32"
            >
              <option value="All">All Types</option>
              <option value="Veg">Veg</option>
              <option value="Non-Veg">Non-Veg</option>
            </select>

            <button type="button" onClick={openAddModal} className="btn-primary">
              <Plus className="h-4 w-4" />
              <span>Add Food Item</span>
            </button>
          </div>
        </div>

        <p className="border-t border-stone-100 pt-2.5 text-xs text-stone-500">
          Showing <strong className="text-stone-800">{filteredItems.length}</strong> of{' '}
          <strong className="text-stone-800">{items.length}</strong> items served in your
          restaurant (synced live with Employee POS Billing).
        </p>
      </div>

      {/* Menu Items Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-stone-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            <span>Loading restaurant menu...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-center text-sm text-stone-500">
            <UtensilsCrossed className="h-6 w-6 text-stone-400" />
            <p>No food items found.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-100 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-3">Item Name</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Half Price</th>
                  <th className="px-4 py-3 text-right">Full / Regular</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredItems.map((item) => (
                  <tr key={item._id} className="transition hover:bg-stone-50/70">
                    <td className="px-4 py-3 font-semibold text-stone-900">{item.name}</td>
                    <td className="px-4 py-3 text-xs text-stone-600">{item.category}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          item.isVeg
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {item.isVeg ? 'Veg' : 'Non-Veg'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-stone-700">
                      {item.hasHalfFull && item.priceHalf != null ? `₹${item.priceHalf}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-stone-900">
                      ₹{item.priceFull}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          title="Edit Item"
                          className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === item._id}
                          onClick={() => handleDelete(item)}
                          title="Remove Item"
                          className="rounded-lg p-2 text-stone-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-stone-900">
                {editingId ? 'Edit Food Item' : 'Add Food Item'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Item Name *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Malai Kofta"
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="input-field"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Type</label>
                  <select
                    value={form.isVeg ? 'veg' : 'nonveg'}
                    onChange={(e) => setForm({ ...form, isVeg: e.target.value === 'veg' })}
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
                  checked={form.hasHalfFull}
                  onChange={(e) => setForm({ ...form, hasHalfFull: e.target.checked })}
                  className="h-4 w-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                />
                <span>Has Half &amp; Full portions</span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                {form.hasHalfFull && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-700">
                      Half Price (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={form.priceHalf}
                      onChange={(e) => setForm({ ...form, priceHalf: e.target.value })}
                      placeholder="140"
                      className="input-field"
                    />
                  </div>
                )}
                <div className={form.hasHalfFull ? '' : 'col-span-2'}>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    {form.hasHalfFull ? 'Full Price (₹) *' : 'Price (₹) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={form.priceFull}
                    onChange={(e) => setForm({ ...form, priceFull: e.target.value })}
                    placeholder="240"
                    className="input-field"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
