import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { UtensilsCrossed, Eye, EyeOff, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { admin, isAuthenticated, needsSetup, login, setupAdmin } = useAuth();
  const navigate = useNavigate();

  const [loginMode, setLoginMode] = useState('admin'); // 'admin' | 'employee'
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={admin?.role === 'employee' ? '/pos' : '/'} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupAdmin(username, email, password);
        navigate('/', { replace: true });
      } else {
        const data = await login(email, password);
        const dest = data?.admin?.role === 'employee' ? '/pos' : '/';
        navigate(dest, { replace: true });
      }
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to authenticate. Check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-orange-50 via-stone-50 to-amber-50/70 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/20">
            <UtensilsCrossed className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">TiffinDesk</h1>
          <p className="mt-1 text-sm text-stone-600">
            {needsSetup
              ? 'Create your first Admin account to get started'
              : loginMode === 'employee'
              ? 'Employee sign in for restaurant dine-in billing'
              : 'Admin sign in to manage tiffins, customers & billing'}
          </p>
        </div>

        <div className="card p-6 sm:p-8">
          {!needsSetup && (
            <div className="mb-5 grid grid-cols-2 rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setLoginMode('admin');
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  loginMode === 'admin'
                    ? 'bg-white text-stone-900 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode('employee');
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  loginMode === 'employee'
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                Employee Login
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            {needsSetup && (
              <div>
                <label className="mb-1.5 block text-sm font-medium text-stone-700">
                  Username
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="kitchen_admin"
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-medium text-stone-700">
                Email address
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  loginMode === 'employee'
                    ? 'staff@tiffindesk.local'
                    : 'admin@tiffindesk.local'
                }
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-stone-700">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={needsSetup ? 8 : 1}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-stone-400 hover:text-stone-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary mt-2 w-full py-3">
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{needsSetup ? 'Creating account...' : 'Signing in...'}</span>
                </>
              ) : (
                <span>
                  {needsSetup
                    ? 'Create Admin Account'
                    : loginMode === 'employee'
                    ? 'Sign in as Employee'
                    : 'Sign in as Admin'}
                </span>
              )}
            </button>
          </form>

          <div className="mt-6 flex items-center justify-center gap-2 border-t border-stone-100 pt-4 text-xs text-stone-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Protected by JWT httpOnly sessions &amp; bcrypt hashing</span>
          </div>
        </div>
      </div>
    </div>
  );
}
