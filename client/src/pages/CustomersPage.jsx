import { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Search,
  Eye,
  Pencil,
  UserX,
  UserCheck,
  X,
  Loader2,
  Phone,
  MapPin,
  Calendar,
  IndianRupee,
  Utensils,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import api from '../api/client';

const EMPTY_FORM = {
  name: '',
  whatsappNumber: '',
  address: '',
  planType: 'Both',
  mealPreference: 'Veg',
  dietaryNotes: '',
  pricePerTiffin: 120,
  startDate: new Date().toISOString().slice(0, 10),
  isActive: true,
};

function formatDate(dateVal) {
  if (!dateVal) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(dateVal));
}

function whatsappHref(number) {
  const digits = String(number || '').replace(/\D/g, '');
  return digits ? `https://wa.me/${digits}` : '#';
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(''); // '' | 'true' | 'false'
  const [prefFilter, setPrefFilter] = useState('');

  const [notice, setNotice] = useState('');
  const [pageError, setPageError] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // View details modal state
  const [viewOpen, setViewOpen] = useState(false);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewData, setViewData] = useState(null);

  const [togglingId, setTogglingId] = useState(null);

  const showToast = (msg) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 3000);
  };

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (planFilter) params.planType = planFilter;
      if (statusFilter) params.isActive = statusFilter;
      if (prefFilter) params.mealPreference = prefFilter;
      const res = await api.get('/customers', { params });
      setCustomers(res.data.customers || []);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [search, planFilter, statusFilter, prefFilter]);

  useEffect(() => {
    const timer = setTimeout(fetchCustomers, 200);
    return () => clearTimeout(timer);
  }, [fetchCustomers]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, startDate: new Date().toISOString().slice(0, 10) });
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (customer) => {
    setEditingId(customer._id);
    setForm({
      name: customer.name || '',
      whatsappNumber: customer.whatsappNumber || '',
      address: customer.address || '',
      planType: customer.planType || 'Both',
      mealPreference: customer.mealPreference || 'Veg',
      dietaryNotes: customer.dietaryNotes || '',
      pricePerTiffin: customer.pricePerTiffin ?? 0,
      startDate: customer.startDate
        ? new Date(customer.startDate).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      isActive: Boolean(customer.isActive),
    });
    setFormError('');
    setModalOpen(true);
  };

  const openViewModal = async (customerId) => {
    setViewOpen(true);
    setViewLoading(true);
    setViewData(null);
    try {
      const res = await api.get(`/customers/${customerId}`);
      setViewData(res.data);
    } catch (err) {
      setPageError(err.response?.data?.message || 'Could not load customer details.');
      setViewOpen(false);
    } finally {
      setViewLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = { ...form, pricePerTiffin: Number(form.pricePerTiffin) };
      if (editingId) {
        await api.put(`/customers/${editingId}`, payload);
        showToast('Customer updated successfully.');
      } else {
        await api.post('/customers', payload);
        showToast('New customer added successfully.');
      }
      setModalOpen(false);
      await fetchCustomers();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Could not save customer.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (customer) => {
    const nextState = !customer.isActive;
    const actionLabel = nextState ? 'reactivate' : 'deactivate (soft-delete)';
    if (!window.confirm(`Are you sure you want to ${actionLabel} "${customer.name}"?`)) return;

    setTogglingId(customer._id);
    setPageError('');
    try {
      const res = await api.patch(`/customers/${customer._id}/status`, { isActive: nextState });
      setCustomers((prev) =>
        prev.map((item) => (item._id === customer._id ? res.data.customer : item))
      );
      showToast(nextState ? `"${customer.name}" reactivated.` : `"${customer.name}" deactivated.`);
      if (statusFilter) {
        await fetchCustomers();
      }
    } catch (err) {
      setPageError(err.response?.data?.message || 'Status update failed.');
    } finally {
      setTogglingId(null);
    }
  };

  const activeCount = customers.filter((c) => c.isActive).length;
  const inactiveCount = customers.length - activeCount;

  return (
    <div className="space-y-5">
      {/* Feedback banners */}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {pageError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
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
              placeholder="Search name, WhatsApp, address..."
              className="input-field pl-10"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
            <select
              aria-label="Filter by plan type"
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value)}
              className="input-field sm:w-36"
            >
              <option value="">All Plans</option>
              <option value="Lunch">Lunch</option>
              <option value="Dinner">Dinner</option>
              <option value="Both">Both</option>
            </select>

            <select
              aria-label="Filter by active status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field sm:w-36"
            >
              <option value="">All Status</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>

            <select
              aria-label="Filter by meal preference"
              value={prefFilter}
              onChange={(e) => setPrefFilter(e.target.value)}
              className="input-field col-span-2 sm:w-32"
            >
              <option value="">All Meals</option>
              <option value="Veg">Veg</option>
              <option value="Non-Veg">Non-Veg</option>
            </select>

            <button
              type="button"
              onClick={openCreateModal}
              className="btn-primary col-span-2 sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              <span>Add Customer</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-2.5 text-xs text-stone-500">
          <span>
            Showing <strong className="text-stone-800">{customers.length}</strong> customer(s)
          </span>
          <span className="text-emerald-700">
            • <strong>{activeCount}</strong> active
          </span>
          <span className="text-stone-500">
            • <strong>{inactiveCount}</strong> inactive
          </span>
          {(search || planFilter || statusFilter || prefFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPlanFilter('');
                setStatusFilter('');
                setPrefFilter('');
              }}
              className="ml-auto font-medium text-brand-600 hover:text-brand-700"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Customer List (Mobile Cards + Desktop Table) */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-stone-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            <span>Loading customers...</span>
          </div>
        ) : customers.length === 0 ? (
          <div className="py-14 text-center text-sm text-stone-500">
            No customers match your current filters. Click &ldquo;Add Customer&rdquo; to add one.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <ul className="divide-y divide-stone-100 md:hidden">
              {customers.map((c) => (
                <li key={c._id} className={`space-y-3 p-4 ${!c.isActive ? 'bg-stone-50/80 opacity-80' : ''}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-stone-900">{c.name}</p>
                      <p className="text-xs text-stone-500">{c.whatsappNumber}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-stone-400">{c.address}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        c.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-stone-200 text-stone-600'
                      }`}
                    >
                      {c.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                      {c.planType}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        c.mealPreference === 'Veg'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {c.mealPreference}
                    </span>
                    <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                      ₹{c.pricePerTiffin}/tiffin
                    </span>
                  </div>

                  {c.dietaryNotes && (
                    <p className="rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-800">
                      Note: {c.dietaryNotes}
                    </p>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openViewModal(c._id)}
                      className="btn-secondary flex-1 py-1.5 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="btn-secondary flex-1 py-1.5 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === c._id}
                      onClick={() => handleToggleActive(c)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        c.isActive
                          ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {c.isActive ? (
                        <>
                          <UserX className="h-3.5 w-3.5" />
                          Deactivate
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          Activate
                        </>
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full divide-y divide-stone-100 text-left text-sm">
                <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Plan & Pref</th>
                    <th className="px-4 py-3">Rate</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {customers.map((c) => (
                    <tr
                      key={c._id}
                      className={`transition hover:bg-stone-50/70 ${!c.isActive ? 'opacity-70' : ''}`}
                    >
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-stone-900">{c.name}</p>
                        <p className="text-xs text-stone-500">{c.whatsappNumber}</p>
                        <p className="mt-0.5 max-w-xs truncate text-xs text-stone-400">
                          {c.address}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                            {c.planType}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              c.mealPreference === 'Veg'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {c.mealPreference}
                          </span>
                        </div>
                        {c.dietaryNotes && (
                          <p className="mt-1 max-w-xs truncate text-xs text-amber-700">
                            {c.dietaryNotes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-stone-900">
                        ₹{c.pricePerTiffin}
                        <span className="text-xs font-normal text-stone-400">/tiffin</span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            c.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-stone-200 text-stone-600'
                          }`}
                        >
                          {c.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openViewModal(c._id)}
                            className="rounded-lg p-2 text-stone-500 hover:bg-sky-50 hover:text-sky-700"
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(c)}
                            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                            title="Edit Customer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={togglingId === c._id}
                            onClick={() => handleToggleActive(c)}
                            className={`rounded-lg p-2 transition ${
                              c.isActive
                                ? 'text-stone-500 hover:bg-rose-50 hover:text-rose-600'
                                : 'text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700'
                            }`}
                            title={c.isActive ? 'Deactivate (Soft-delete)' : 'Reactivate'}
                          >
                            {c.isActive ? (
                              <UserX className="h-4 w-4" />
                            ) : (
                              <UserCheck className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-stone-900">
                {editingId ? 'Edit Customer' : 'Add Customer'}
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
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Name *</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="input-field"
                    placeholder="Aarav Sharma"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    WhatsApp Number *
                  </label>
                  <input
                    required
                    value={form.whatsappNumber}
                    onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                    className="input-field"
                    placeholder="+919876543210"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Delivery Address *
                </label>
                <textarea
                  required
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="input-field"
                  placeholder="House/Flat No, Street, Area"
                />
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Plan Type</label>
                  <select
                    value={form.planType}
                    onChange={(e) => setForm({ ...form, planType: e.target.value })}
                    className="input-field"
                  >
                    <option value="Lunch">Lunch</option>
                    <option value="Dinner">Dinner</option>
                    <option value="Both">Both</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">Preference</label>
                  <select
                    value={form.mealPreference}
                    onChange={(e) => setForm({ ...form, mealPreference: e.target.value })}
                    className="input-field"
                  >
                    <option value="Veg">Veg</option>
                    <option value="Non-Veg">Non-Veg</option>
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    Price / Tiffin (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.pricePerTiffin}
                    onChange={(e) => setForm({ ...form, pricePerTiffin: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-stone-700">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                      className="h-4 w-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>Active subscriber</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Dietary Notes
                </label>
                <input
                  value={form.dietaryNotes}
                  onChange={(e) => setForm({ ...form, dietaryNotes: e.target.value })}
                  className="input-field"
                  placeholder="e.g. Less oil, no onion/garlic on Tue"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Customer Details Modal */}
      {viewOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-stone-900">Customer Details</h2>
              <button
                type="button"
                onClick={() => setViewOpen(false)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {viewLoading || !viewData ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-stone-500">
                <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
                <span>Loading details...</span>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xl font-bold text-stone-900">{viewData.customer.name}</h3>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                        {viewData.customer.planType}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          viewData.customer.mealPreference === 'Veg'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {viewData.customer.mealPreference}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          viewData.customer.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {viewData.customer.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                  <a
                    href={whatsappHref(viewData.customer.whatsappNumber)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                </div>

                <div className="space-y-2.5 rounded-xl bg-stone-50 p-4 text-sm text-stone-700">
                  <div className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 shrink-0 text-stone-400" />
                    <span>{viewData.customer.whatsappNumber}</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                    <span>{viewData.customer.address}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <IndianRupee className="h-4 w-4 shrink-0 text-stone-400" />
                    <span>₹{viewData.customer.pricePerTiffin} per tiffin</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Calendar className="h-4 w-4 shrink-0 text-stone-400" />
                    <span>Started {formatDate(viewData.customer.startDate)}</span>
                  </div>
                  {viewData.customer.dietaryNotes && (
                    <div className="flex items-start gap-2.5 pt-1 text-amber-800">
                      <Utensils className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>{viewData.customer.dietaryNotes}</span>
                    </div>
                  )}
                </div>

                {/* Delivery Stats */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-emerald-50 p-3 text-center">
                    <p className="text-lg font-bold text-emerald-700">
                      {viewData.stats.delivered}
                    </p>
                    <p className="text-[11px] font-medium text-emerald-700/80">Delivered</p>
                  </div>
                  <div className="rounded-xl bg-rose-50 p-3 text-center">
                    <p className="text-lg font-bold text-rose-700">{viewData.stats.skipped}</p>
                    <p className="text-[11px] font-medium text-rose-700/80">Skipped</p>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-3 text-center">
                    <p className="text-lg font-bold text-amber-700">
                      ₹{viewData.stats.extraCharges}
                    </p>
                    <p className="text-[11px] font-medium text-amber-700/80">Extras</p>
                  </div>
                </div>

                {/* Recent Logs */}
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
                    Recent Delivery Logs
                  </h4>
                  {viewData.recentLogs.length === 0 ? (
                    <p className="text-xs text-stone-500">No delivery logs recorded yet.</p>
                  ) : (
                    <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
                      {viewData.recentLogs.map((log) => (
                        <li
                          key={log._id}
                          className="flex items-center justify-between px-3.5 py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium text-stone-800">
                              {formatDate(log.date)}
                            </span>
                            <span className="ml-2 text-stone-500">{log.mealType}</span>
                            {log.extraItems?.length > 0 && (
                              <span className="ml-2 text-brand-600">
                                (+{log.extraItems.length} extra)
                              </span>
                            )}
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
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
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setViewOpen(false)} className="btn-secondary">
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewOpen(false);
                      openEditModal(viewData.customer);
                    }}
                    className="btn-primary"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Customer
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
