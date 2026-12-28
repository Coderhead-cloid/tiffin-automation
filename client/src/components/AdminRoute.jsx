import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function AdminRoute() {
  const { admin } = useAuth();
  if (admin?.role === 'employee') {
    return <Navigate to="/pos" replace />;
  }
  return <Outlet />;
}
