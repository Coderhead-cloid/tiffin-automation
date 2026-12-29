import { useState } from 'react';
import { UtensilsCrossed, ReceiptIndianRupee, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PosBillingView from '../components/PosBillingView';

export default function PosBillingPage() {
  const { admin, logout } = useAuth();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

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
              <p className="truncate text-[11px] capitalize text-stone-500">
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

      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-stone-200/80 bg-white/95 px-4 backdrop-blur lg:px-6">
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
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          <PosBillingView />
        </main>
      </div>

      {confirmSignOut && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-stone-900">Confirm Sign Out</h2>
            <p className="mt-2 text-sm text-stone-600">Do you want to confirm sign out?</p>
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
