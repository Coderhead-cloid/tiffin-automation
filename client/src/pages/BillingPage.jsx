import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ReceiptIndianRupee,
  Calculator,
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  AlertCircle,
  Download,
  X,
  Settings,
  MessageCircle,
  Image as ImageIcon,
  Send,
} from 'lucide-react';
import api from '../api/client';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatSentTime(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

export default function BillingPage() {
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [report, setReport] = useState([]);
  const [upiConfigured, setUpiConfigured] = useState(true);
  const [summary, setSummary] = useState({
    customerCount: 0,
    totalDelivered: 0,
    totalSkipped: 0,
    totalExtraCharges: 0,
    totalPayable: 0,
    totalCollected: 0,
    totalPending: 0,
  });
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [sendingWaId, setSendingWaId] = useState(null);

  // Bill Card Preview Modal state
  const [cardModalRow, setCardModalRow] = useState(null);
  const [cardImageUrl, setCardImageUrl] = useState('');
  const [cardLoading, setCardLoading] = useState(false);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const showToast = (msg) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 4000);
  };

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/billing/calculate', { params: { month, year } });
      setReport(res.data.report || []);
      setSummary(res.data.summary || {});
      setUpiConfigured(Boolean(res.data.upiConfigured));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load monthly billing report.');
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Clean up object URL when modal closes
  const closeCardModal = () => {
    if (cardImageUrl) {
      window.URL.revokeObjectURL(cardImageUrl);
    }
    setCardImageUrl('');
    setCardModalRow(null);
  };

  const ensureInvoiceId = async (row) => {
    if (row.invoiceId) return row.invoiceId;
    const calcRes = await api.post('/billing/calculate', { month, year });
    const matched = (calcRes.data.report || []).find(
      (r) => String(r.customerId) === String(row.customerId)
    );
    return matched?.invoiceId || null;
  };

  const handleSyncInvoices = async () => {
    setSyncing(true);
    setError('');
    try {
      const res = await api.post('/billing/calculate', { month, year });
      setReport(res.data.report || []);
      setSummary(res.data.summary || {});
      setUpiConfigured(Boolean(res.data.upiConfigured));
      showToast(res.data.message || `Synced invoices for ${MONTHS[month - 1]} ${year}.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not calculate & sync invoices.');
    } finally {
      setSyncing(false);
    }
  };

  const handlePreviewCard = async (row) => {
    setCardModalRow(row);
    setCardLoading(true);
    setError('');
    try {
      const invoiceId = await ensureInvoiceId(row);
      if (!invoiceId) throw new Error('Could not create/locate invoice record.');

      const res = await api.get(`/invoices/${invoiceId}/card-image`, {
        params: { refresh: true },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'image/png' });
      const url = window.URL.createObjectURL(blob);
      setCardImageUrl(url);
      setCardModalRow({ ...row, invoiceId });
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load Bill Card preview.');
      setCardModalRow(null);
    } finally {
      setCardLoading(false);
    }
  };

  const handleDownloadCard = async (row) => {
    setError('');
    try {
      const invoiceId = await ensureInvoiceId(row);
      if (!invoiceId) throw new Error('Could not create/locate invoice record.');

      const res = await api.get(`/invoices/${invoiceId}/card-image`, {
        params: { download: true, refresh: true },
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'image/png' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = row.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.href = url;
      a.download = `bill-card-${safeName}-${year}-${String(month).padStart(2, '0')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast(`Downloaded Bill Card PNG for ${row.customerName}.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not download Bill Card image.');
    }
  };

  const handleTogglePayment = async (row) => {
    const nextStatus = row.paymentStatus === 'Paid' ? 'Pending' : 'Paid';
    setUpdatingId(row.customerId);
    setError('');
    try {
      const invoiceId = await ensureInvoiceId(row);
      if (!invoiceId) throw new Error('Could not create/locate invoice record.');

      const res = await api.patch(`/invoices/${invoiceId}/status`, { paymentStatus: nextStatus });
      await fetchReport();
      showToast(res.data.message || `${row.customerName} marked as ${nextStatus}.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not update payment status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDownloadPdf = async (row) => {
    setDownloadingId(row.customerId);
    setError('');
    try {
      const invoiceId = await ensureInvoiceId(row);
      if (!invoiceId) throw new Error('Could not create/locate invoice record.');

      const res = await api.get(`/invoices/${invoiceId}/pdf`, {
        params: { refresh: true },
        responseType: 'blob',
      });

      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      const safeName = row.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.href = url;
      a.download = `invoice-${safeName}-${year}-${String(month).padStart(2, '0')}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast(`Downloaded PDF receipt for ${row.customerName}.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not download PDF invoice.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSendWhatsAppBill = async (row) => {
    setSendingWaId(row.customerId);
    setError('');
    try {
      const invoiceId = await ensureInvoiceId(row);
      if (!invoiceId) throw new Error('Could not create/locate invoice record.');

      const res = await api.post(`/invoices/${invoiceId}/send-bill`);
      await fetchReport();

      if (res.data.sent) {
        showToast(res.data.message || `Bill Card sent to ${row.customerName}!`);
      } else {
        showToast(res.data.message || 'Simulated send logged (open WhatsApp link or download PNG).');
        if (res.data.waMeLink) {
          window.open(res.data.waMeLink, '_blank', 'noopener,noreferrer');
        }
      }
    } catch (err) {
      await fetchReport();
      setError(err.response?.data?.message || err.message || 'Could not send bill on WhatsApp.');
    } finally {
      setSendingWaId(null);
    }
  };

  const handleSendAllUnsent = async () => {
    if (
      !window.confirm(
        `Send Bill Cards on WhatsApp to all unsent customers for ${MONTHS[month - 1]} ${year}?`
      )
    ) {
      return;
    }

    setBulkSending(true);
    setError('');
    try {
      const res = await api.post('/invoices/send-all-unsent', { month, year });
      await fetchReport();
      showToast(res.data.message || 'Bulk WhatsApp sending finished.');
    } catch (err) {
      setError(err.response?.data?.message || 'Bulk send failed.');
    } finally {
      setBulkSending(false);
    }
  };

  const unsentCount = report.filter(
    (r) => r.whatsappSendStatus !== 'Sent' && r.totalAmount > 0
  ).length;

  const filteredRows = report.filter((row) => {
    const matchesSearch =
      !search.trim() ||
      row.customerName.toLowerCase().includes(search.trim().toLowerCase()) ||
      row.whatsappNumber?.includes(search.trim());
    const matchesStatus = !statusFilter || row.paymentStatus === statusFilter;
    return matchesSearch && matchesStatus;
  });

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
      {!upiConfigured && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <span>
            Add your Restaurant <strong>UPI ID</strong> in Settings to embed scannable payment QR
            codes inside your Bill Cards.
          </span>
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <Settings className="h-3.5 w-3.5" />
            Open Settings
          </Link>
        </div>
      )}

      {/* Period Picker & Bulk Actions */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5">
          <select
            aria-label="Billing month"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="input-field w-40"
          >
            {MONTHS.map((name, idx) => (
              <option key={name} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>
          <input
            aria-label="Billing year"
            type="number"
            min="2020"
            max="2100"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="input-field w-28"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSendAllUnsent}
            disabled={bulkSending || unsentCount === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {bulkSending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>
              Send All Unsent Bills{unsentCount > 0 ? ` (${unsentCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSyncInvoices}
            disabled={syncing}
            className="btn-primary"
          >
            {syncing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Calculator className="h-4 w-4" />
            )}
            <span>{syncing ? 'Calculating...' : 'Calculate & Sync Invoices'}</span>
          </button>
        </div>
      </div>

      {/* Monthly KPI Summary Cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Total Delivered
          </p>
          <p className="mt-1.5 text-2xl font-bold text-stone-900">{summary.totalDelivered || 0}</p>
          <p className="text-xs text-stone-500">{summary.totalSkipped || 0} skipped excluded</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Extra Charges
          </p>
          <p className="mt-1.5 text-2xl font-bold text-brand-700">
            ₹{(summary.totalExtraCharges || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-stone-500">Add-ons across month</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Total Payable
          </p>
          <p className="mt-1.5 text-2xl font-bold text-stone-900">
            ₹{(summary.totalPayable || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-stone-500">
            {MONTHS[month - 1]} {year}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Collected / Pending
          </p>
          <p className="mt-1.5 text-lg font-bold text-emerald-700">
            ₹{(summary.totalCollected || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-xs font-medium text-amber-700">
            Pending: ₹{(summary.totalPending || 0).toLocaleString('en-IN')}
          </p>
        </div>
      </section>

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer..."
            className="input-field pl-10"
          />
        </div>
        <select
          aria-label="Filter by payment status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field sm:w-44"
        >
          <option value="">All Payment Status</option>
          <option value="Pending">Pending</option>
          <option value="Paid">Paid</option>
        </select>
      </div>

      {/* Monthly Report Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-stone-900">
            Monthly Report • {MONTHS[month - 1]} {year}
          </h2>
          <span className="text-xs text-stone-500">
            Formula: Delivered × Rate + Extras (Skipped excluded)
          </span>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-14 text-sm text-stone-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
            <span>Calculating monthly report...</span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <ReceiptIndianRupee className="h-7 w-7 text-stone-400" />
            <p className="text-sm font-medium text-stone-700">
              No customers found for {MONTHS[month - 1]} {year}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-100 text-left text-sm">
              <thead className="bg-stone-50 text-xs font-semibold uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3 text-center">Delivered / Skip</th>
                  <th className="px-4 py-3 text-right">Total Payable</th>
                  <th className="px-4 py-3 text-center">Payment</th>
                  <th className="px-4 py-3 text-center">WhatsApp</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredRows.map((row) => {
                  const isBusy = updatingId === row.customerId;
                  const isDownloading = downloadingId === row.customerId;
                  const isSendingWa = sendingWaId === row.customerId;
                  const waStatus = row.whatsappSendStatus || 'Not Sent';

                  return (
                    <tr key={row.customerId} className="transition hover:bg-stone-50/70">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-stone-900">{row.customerName}</p>
                        <p className="text-xs text-stone-500">
                          {row.planType} • ₹{row.pricePerTiffin}/tiffin
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            {row.totalDelivered}
                          </span>
                          <span className="text-stone-300">/</span>
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                            {row.totalSkipped}
                          </span>
                        </div>
                        {row.extraCharges > 0 && (
                          <p className="mt-0.5 text-[11px] text-brand-700">
                            +₹{row.extraCharges} extras
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-stone-900">
                        ₹{row.totalAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            row.paymentStatus === 'Paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {row.paymentStatus === 'Paid' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {row.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span
                          title={row.lastSendError || ''}
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            waStatus === 'Sent'
                              ? 'bg-emerald-50 text-emerald-700'
                              : waStatus === 'Failed'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {waStatus === 'Not Sent' ? 'Pending' : waStatus}
                        </span>
                        {row.lastSentAt && (
                          <p className="mt-0.5 text-[10px] text-stone-400">
                            {formatSentTime(row.lastSentAt)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePreviewCard(row)}
                            title="Preview Bill Card PNG"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">Card</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => handleDownloadPdf(row)}
                            title="Download PDF Invoice"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                          >
                            {isDownloading ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden 2xl:inline">PDF</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSendingWa || row.totalAmount <= 0}
                            onClick={() => handleSendWhatsAppBill(row)}
                            title={
                              waStatus === 'Sent'
                                ? 'Resend Bill Card on WhatsApp'
                                : 'Send Bill Card on WhatsApp'
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-40"
                          >
                            {isSendingWa ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <MessageCircle className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden xl:inline">
                              {waStatus === 'Sent' ? 'Resend' : 'Send'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTogglePayment(row)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                              row.paymentStatus === 'Paid'
                                ? 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                                : 'bg-emerald-600 text-white hover:bg-emerald-700'
                            } disabled:opacity-50`}
                          >
                            {isBusy
                              ? '...'
                              : row.paymentStatus === 'Paid'
                              ? 'Mark Pending'
                              : 'Mark Paid'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bill Card PNG Preview Modal */}
      {cardModalRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5">
              <div>
                <h2 className="text-base font-semibold text-stone-900">Bill Card Preview</h2>
                <p className="text-xs text-stone-500">
                  {cardModalRow.customerName} • {MONTHS[month - 1]} {year}
                </p>
              </div>
              <button
                type="button"
                onClick={closeCardModal}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-stone-100 p-4">
              {cardLoading || !cardImageUrl ? (
                <div className="flex flex-col items-center justify-center gap-2 py-20 text-sm text-stone-500">
                  <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
                  <span>Rendering 800×1100 Bill Card PNG...</span>
                </div>
              ) : (
                <img
                  src={cardImageUrl}
                  alt={`Bill Card for ${cardModalRow.customerName}`}
                  className="mx-auto w-full rounded-xl shadow-md"
                />
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-stone-100 bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => handleDownloadCard(cardModalRow)}
                className="btn-secondary flex-1 py-2 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download PNG
              </button>
              <button
                type="button"
                disabled={sendingWaId === cardModalRow.customerId || cardModalRow.totalAmount <= 0}
                onClick={() => handleSendWhatsAppBill(cardModalRow)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
              >
                {sendingWaId === cardModalRow.customerId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5" />
                )}
                Send on WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
