import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Truck,
  ReceiptIndianRupee,
  FileText,
  Settings,
  LogOut,
  UtensilsCrossed,
  Utensils,
  QrCode,
  ChefHat,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const navItems = [
  { to: '/', label: 'Overview', fullLabel: 'Dashboard Overview', icon: LayoutDashboard, end: true },
  { to: '/customers', label: 'Customers', fullLabel: 'Customers', icon: Users },
  { to: '/dispatch', label: 'Dispatch', fullLabel: 'Daily Dispatch', icon: Truck },
  { to: '/menu-items', label: 'Menu', fullLabel: 'Menu Items', icon: Utensils },
  { to: '/billing', label: 'Billing', fullLabel: 'Billing', icon: ReceiptIndianRupee },
  { to: '/invoices', label: 'Invoices', fullLabel: 'Invoices', icon: FileText },
  { to: '/tables', label: 'QR/NFC', fullLabel: 'Table QR / NFC', icon: QrCode },
  { to: '/kitchen', label: 'KDS', fullLabel: 'Kitchen KDS', icon: ChefHat },
  { to: '/settings', label: 'Settings', fullLabel: 'Settings', icon: Settings },
];

export default function DashboardLayout() {
  const { admin, logout } = useAuth();
  const location = useLocation();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const currentItem =
    navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) || navItems[0];

  const todayFormatted = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date());

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-stone-200 bg-white lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-stone-100 px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <UtensilsCrossed className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-bold tracking-tight text-stone-900">
              TiffinDesk
            </p>
            <p className="truncate text-[11px] font-medium text-stone-500">
              Kitchen Automation
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {navItems.map(({ to, fullLabel, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 shadow-sm ring-1 ring-brand-200/70'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{fullLabel}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-stone-100 p-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-stone-50 p-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-bold uppercase text-brand-700">
              {(admin?.username || 'A').charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">
                {admin?.username || 'Admin'}
              </p>
              <p className="truncate text-xs text-stone-500">{admin?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmSignOut(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-sm font-medium text-stone-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-stone-200/80 bg-white/90 px-4 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white lg:hidden">
              <UtensilsCrossed className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-tight text-stone-900 lg:text-lg">
                {currentItem.fullLabel}
              </h1>
              <p className="text-xs text-stone-500">{todayFormatted}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              title="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 text-stone-600 transition hover:bg-red-50 hover:text-red-600 lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 lg:px-8 lg:py-8 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur lg:hidden"
      >
        <div className="flex overflow-x-auto px-1 pt-1.5">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-w-[68px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-medium transition ${
                  isActive ? 'text-brand-600' : 'text-stone-500 hover:text-stone-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                      isActive ? 'bg-brand-50 text-brand-600' : ''
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Admin Sign Out Confirmation Modal */}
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
