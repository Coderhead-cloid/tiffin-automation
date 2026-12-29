import { useEffect, useState } from 'react';
import {
  Store,
  Shield,
  KeyRound,
  LogOut,
  CheckCircle2,
  Save,
  AlertCircle,
  Loader2,
  CalendarClock,
  Play,
  Users,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

export default function SettingsPage() {
  const { admin, logout } = useAuth();

  // Restaurant & Auto-Billing Settings state
  const [restaurantName, setRestaurantName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState('');
  const [autoSendWhatsappEnabled, setAutoSendWhatsappEnabled] = useState(false);
  const [autoSendTime, setAutoSendTime] = useState('20:00');
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');
  const [settingsErr, setSettingsErr] = useState('');

  // Test Auto-Send WhatsApp state
  const [testPhone, setTestPhone] = useState('');
  const [testingWa, setTestingWa] = useState(false);
  const [testWaResult, setTestWaResult] = useState(null);

  // Auto Send multi-customer state
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState([]);
  const [testingJob, setTestingJob] = useState(false);
  const [testResult, setTestResult] = useState(null);

  // Employee Management state
  const [employees, setEmployees] = useState([]);
  const [empUsername, setEmpUsername] = useState('');
  const [empEmail, setEmpEmail] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empSaving, setEmpSaving] = useState(false);
  const [empMsg, setEmpMsg] = useState('');
  const [empErr, setEmpErr] = useState('');

  // Sign-out confirmation state
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  // Password Change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/settings')
      .then((res) => {
        if (!active) return;
        const s = res.data.settings || {};
        setRestaurantName(s.restaurantName || '');
        setUpiId(s.upiId || '');
        setContactNumber(s.contactNumber || '');
        setAddress(s.address || '');
        setAutoSendWhatsappEnabled(Boolean(s.autoSendWhatsappEnabled));
        setAutoSendTime(s.autoSendTime || '20:00');
      })
      .catch(() => {
        if (active) setSettingsErr('Could not load restaurant settings.');
      })
      .finally(() => {
        if (active) setLoadingSettings(false);
      });
    api
      .get('/auth/employees')
      .then((res) => {
        if (active) setEmployees(res.data.employees || []);
      })
      .catch(() => {});
    api
      .get('/customers', { params: { isActive: 'true' } })
      .then((res) => {
        if (!active) return;
        const list = res.data.customers || [];
        setCustomers(list);
        setSelectedCustomerIds(list.map((c) => c._id));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    setEmpSaving(true);
    setEmpMsg('');
    setEmpErr('');
    try {
      const res = await api.post('/auth/employees', {
        username: empUsername,
        email: empEmail,
        password: empPassword,
      });
      setEmployees((prev) => [res.data.employee, ...prev]);
      setEmpUsername('');
      setEmpEmail('');
      setEmpPassword('');
      setEmpMsg(`Employee "${res.data.employee.username}" created.`);
    } catch (err) {
      setEmpErr(err.response?.data?.message || 'Could not create employee login.');
    } finally {
      setEmpSaving(false);
    }
  };

  const handleDeleteEmployee = async (emp) => {
    if (!window.confirm(`Delete employee login "${emp.username}"?`)) return;
    try {
      await api.delete(`/auth/employees/${emp._id}`);
      setEmployees((prev) => prev.filter((item) => item._id !== emp._id));
    } catch (err) {
      setEmpErr(err.response?.data?.message || 'Could not delete employee.');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg('');
    setSettingsErr('');
    try {
      const res = await api.put('/settings', {
        restaurantName,
        upiId,
        contactNumber,
        address,
        autoSendWhatsappEnabled,
        autoSendTime,
      });
      const s = res.data.settings || {};
      setRestaurantName(s.restaurantName || '');
      setUpiId(s.upiId || '');
      setContactNumber(s.contactNumber || '');
      setAddress(s.address || '');
      setAutoSendWhatsappEnabled(Boolean(s.autoSendWhatsappEnabled));
      setAutoSendTime(s.autoSendTime || '20:00');
      setSettingsMsg('Settings saved. Bill Cards & month-end scheduler updated.');
    } catch (err) {
      setSettingsErr(err.response?.data?.message || 'Could not save restaurant settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestWhatsApp = async () => {
    if (!testPhone.trim()) {
      setSettingsErr('Please enter a Test Phone Number (e.g. 9876543210).');
      return;
    }

    setTestingWa(true);
    setSettingsErr('');
    setTestWaResult(null);
    try {
      const res = await api.post('/settings/test-whatsapp', { testPhone: testPhone.trim() });
      setTestWaResult({ ok: true, data: res.data });
    } catch (err) {
      setTestWaResult({
        ok: false,
        data: err.response?.data || { message: err.message },
      });
    } finally {
      setTestingWa(false);
    }
  };

  const allCustomersSelected =
    customers.length > 0 && selectedCustomerIds.length === customers.length;

  const toggleSelectCustomer = (id) => {
    setSelectedCustomerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllCustomers = () => {
    if (allCustomersSelected) {
      setSelectedCustomerIds([]);
    } else {
      setSelectedCustomerIds(customers.map((c) => c._id));
    }
  };

  const handleTestAutoBilling = async () => {
    if (selectedCustomerIds.length === 0) {
      setSettingsErr('Please select at least one customer to send bills.');
      return;
    }

    if (
      !window.confirm(
        `Send monthly bills via WhatsApp to ${selectedCustomerIds.length} selected customer(s) for the current month?`
      )
    ) {
      return;
    }

    setTestingJob(true);
    setSettingsErr('');
    setTestResult(null);
    try {
      const now = new Date();
      const res = await api.post('/invoices/send-selected', {
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        customerIds: selectedCustomerIds,
      });
      setTestResult(res.data);
    } catch (err) {
      setSettingsErr(err.response?.data?.message || 'Auto send failed.');
    } finally {
      setTestingJob(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      await api.patch('/auth/password', { currentPassword, newPassword });
      setMessage('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      {/* Restaurant Settings + Auto-Billing Scheduler */}
      <section className="card p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Store className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-stone-900">Restaurant Settings</h2>
            <p className="text-xs text-stone-500">
              Used on branded Bill Card PNGs, dynamic UPI QR codes &amp; PDF invoices
            </p>
          </div>
        </div>

        {settingsMsg && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{settingsMsg}</span>
          </div>
        )}
        {settingsErr && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{settingsErr}</span>
          </div>
        )}

        {loadingSettings ? (
          <div className="flex items-center gap-2 py-6 text-sm text-stone-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            <span>Loading settings...</span>
          </div>
        ) : (
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Restaurant Name *
                </label>
                <input
                  required
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  placeholder="Annapurna Tiffin Kitchen"
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  UPI ID (pa)
                </label>
                <input
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="kitchen@okicici"
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Contact Number
              </label>
              <input
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="+919876543210"
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Kitchen Address
              </label>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Shop 12, Main Market, Sector 14, Gurugram"
                className="input-field"
              />
            </div>

            {/* Smart Month-End Auto-Send Controls */}
            <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-semibold text-stone-900">
                  Month-End Auto-Billing &amp; WhatsApp
                </h3>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-stone-800">
                  <input
                    type="checkbox"
                    checked={autoSendWhatsappEnabled}
                    onChange={(e) => setAutoSendWhatsappEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span>Auto-send Bill Cards on the last day of every month</span>
                </label>

                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-stone-600">Send Time (IST)</label>
                  <input
                    type="time"
                    value={autoSendTime}
                    onChange={(e) => setAutoSendTime(e.target.value)}
                    className="input-field w-32 py-1.5 text-sm"
                  />
                </div>
              </div>

              {/* Multi-customer selector for Auto Send */}
              <div className="border-t border-stone-200 pt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-stone-700">
                    Select Customers for Auto Send ({selectedCustomerIds.length}/{customers.length})
                  </label>
                  {customers.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSelectAllCustomers}
                      className="text-xs font-semibold text-brand-600 hover:text-brand-700"
                    >
                      {allCustomersSelected ? 'Deselect All' : 'Select All'}
                    </button>
                  )}
                </div>

                {customers.length === 0 ? (
                  <p className="text-xs text-stone-500">No active customers found.</p>
                ) : (
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-stone-200 bg-white divide-y divide-stone-100">
                    {customers.map((c) => {
                      const checked = selectedCustomerIds.includes(c._id);
                      return (
                        <label
                          key={c._id}
                          className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-stone-50"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectCustomer(c._id)}
                              className="h-3.5 w-3.5 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                            />
                            <span className="truncate font-medium text-stone-900">{c.name}</span>
                          </div>
                          <span className="shrink-0 text-stone-500">{c.whatsappNumber}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="border-t border-stone-200 pt-3 space-y-2.5">
                <label className="block text-xs font-semibold text-stone-700">
                  Test Auto-Send (Single Number — Won&apos;t Spam Customers)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="tel"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="919876543210 or 9876543210"
                    className="input-field flex-1 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={testingWa}
                    onClick={handleTestWhatsApp}
                    className="btn-ternary shrink-0 py-2 text-xs"
                  >
                    {testingWa ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>{testingWa ? 'Sending...' : 'Test Auto-Send'}</span>
                  </button>
                </div>

                {testWaResult && (
                  <div
                    className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                      testWaResult.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-900'
                    }`}
                  >
                    <p className="font-semibold">
                      {testWaResult.ok ? 'Meta API Success' : 'Meta API Error'}:{' '}
                      {testWaResult.data?.message}
                    </p>
                    <pre className="max-h-48 overflow-auto rounded-lg bg-white/80 p-2 text-[11px] text-stone-800">
                      {JSON.stringify(testWaResult.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              <p className="text-xs text-stone-500">
                Automatically detects 28, 29 (leap year), 30, or 31-day month-end in{' '}
                <strong>Asia/Kolkata</strong> timezone.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={savingSettings} className="btn-primary">
                <Save className="h-4 w-4" />
                <span>{savingSettings ? 'Saving...' : 'Save Restaurant Settings'}</span>
              </button>

              <button
                type="button"
                disabled={testingJob || selectedCustomerIds.length === 0}
                onClick={handleTestAutoBilling}
                className="btn-secondary border-brand-200 text-brand-700 hover:bg-brand-50"
              >
                {testingJob ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>
                  {testingJob
                    ? 'Sending...'
                    : `Auto Send${selectedCustomerIds.length > 0 ? ` (${selectedCustomerIds.length})` : ''}`}
                </span>
              </button>
            </div>

            {testResult && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 space-y-1">
                <p className="font-semibold">{testResult.message}</p>
                <p>
                  Sent: <strong>{testResult.sentCount ?? 0}</strong> • Failed:{' '}
                  <strong>{testResult.failedCount ?? 0}</strong> • Skipped:{' '}
                  <strong>{testResult.skippedCount ?? 0}</strong>
                </p>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Employee Logins */}
      <section className="card p-6">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-stone-900">Employee Logins</h2>
            <p className="text-xs text-stone-500">
              Employees only see Restaurant Billing (POS) and Razorpay QR checkout
            </p>
          </div>
        </div>

        {empMsg && (
          <div className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{empMsg}</span>
          </div>
        )}
        {empErr && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-700">
            {empErr}
          </div>
        )}

        <form onSubmit={handleCreateEmployee} className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            required
            minLength={3}
            value={empUsername}
            onChange={(e) => setEmpUsername(e.target.value)}
            placeholder="Name (e.g. Rahul)"
            className="input-field"
          />
          <input
            type="email"
            required
            value={empEmail}
            onChange={(e) => setEmpEmail(e.target.value)}
            placeholder="rahul@tiffindesk.local"
            className="input-field"
          />
          <input
            type="password"
            required
            minLength={8}
            value={empPassword}
            onChange={(e) => setEmpPassword(e.target.value)}
            placeholder="Password (min 8)"
            className="input-field"
          />
          <button type="submit" disabled={empSaving} className="btn-primary sm:col-span-3 sm:w-fit">
            <UserPlus className="h-4 w-4" />
            <span>{empSaving ? 'Creating...' : 'Create Employee Login'}</span>
          </button>
        </form>

        {employees.length === 0 ? (
          <p className="text-xs text-stone-500">No employee accounts yet.</p>
        ) : (
          <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
            {employees.map((emp) => (
              <li key={emp._id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-stone-900">{emp.username}</p>
                  <p className="truncate text-xs text-stone-500">{emp.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteEmployee(emp)}
                  className="rounded-lg p-2 text-stone-400 hover:bg-red-50 hover:text-red-600"
                  title="Delete Employee"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Admin Profile */}
      <section className="card p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-lg font-bold uppercase text-brand-700">
            {(admin?.username || 'A').charAt(0)}
          </div>
          <div>
            <h2 className="text-base font-semibold text-stone-900">{admin?.username}</h2>
            <p className="text-sm text-stone-500">{admin?.email}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600">
          <Shield className="h-4 w-4 text-emerald-600" />
          <span>Authenticated with JWT httpOnly cookie &amp; bcrypt password hashing</span>
        </div>
      </section>

      {/* Change Password */}
      <section className="card p-6">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-brand-600" />
          <h2 className="text-base font-semibold text-stone-900">Change Password</h2>
        </div>

        {message && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input-field"
            />
          </div>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>

      {/* Sign Out */}
      <section className="card p-6">
        <h2 className="text-base font-semibold text-stone-900">Session</h2>
        <p className="mt-1 text-sm text-stone-500">
          Clear your JWT session cookie and return to the login screen.
        </p>
        <button
          type="button"
          onClick={() => setConfirmSignOut(true)}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </section>

      {/* Version Details */}
      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Version Details</h2>
            <p className="mt-0.5 text-xs text-stone-500">
              TiffinDesk — Restaurant &amp; Tiffin Automation Platform
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
            v1.0.0 • Live
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-stone-100 pt-3 text-xs text-stone-600 sm:grid-cols-2">
          <p>
            <strong className="text-stone-800">Modules:</strong> Overview, Customers, Dispatch,
            Menu Items, Billing &amp; PDFs, Staff POS
          </p>
          <p>
            <strong className="text-stone-800">Billing Engine:</strong> Monthly IST Auto-Send &amp;
            Meta WhatsApp Cloud API
          </p>
        </div>
      </section>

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
    </div>
  );
}
