import { Navigate, Outlet, useLocation } from 'react-router';
import { useMe } from '../lib/queries.js';

// Pages that need an account. Signing in brings people back to the one they wanted.
export function Private() {
  const { user } = useMe();
  const { pathname, search } = useLocation();
  if (user === undefined) return null;
  if (!user) {
    return <Navigate to={`/signin?next=${encodeURIComponent(pathname + search)}`} replace />;
  }
  return <Outlet />;
}
