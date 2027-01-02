import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import DashboardLayout from './components/DashboardLayout';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import CustomersPage from './pages/CustomersPage';
import DispatchPage from './pages/DispatchPage';
import BillingPage from './pages/BillingPage';
import SettingsPage from './pages/SettingsPage';
import MenuItemsPage from './pages/MenuItemsPage';
import PosBillingPage from './pages/PosBillingPage';
import PosBillingView from './components/PosBillingView';
import TableOrderPage from './pages/TableOrderPage';
import KitchenKdsPage from './pages/KitchenKdsPage';
import TablesQrPage from './pages/TablesQrPage';

export default function App() {
  return (
    <Routes>
      {/* Public NFC / QR customer table ordering & live Kitchen KDS */}
      <Route path="/table/:tableNumber" element={<TableOrderPage />} />
      <Route path="/kitchen" element={<KitchenKdsPage />} />

      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/pos" element={<PosBillingPage />} />

        <Route element={<AdminRoute />}>
          <Route element={<DashboardLayout />}>
            <Route index element={<OverviewPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="dispatch" element={<DispatchPage />} />
            <Route path="menu-items" element={<MenuItemsPage />} />
            <Route path="billing" element={<PosBillingView />} />
            <Route path="invoices" element={<BillingPage />} />
            <Route path="tables" element={<TablesQrPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
