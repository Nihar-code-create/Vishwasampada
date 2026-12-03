import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export default function ProtectedRoute({ children }) {
  const { isSignedIn } = useAuth();
  const location = useLocation();

  if (!isSignedIn) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return children;
}

// The mod-only pages (Users, Revenue). This is convenience, not
// security: every endpoint behind them re-checks the caller's role
// server-side, so the worst a non-mod can do by guessing the URL is see
// an empty page instead of a 403.
export function ModRoute({ children }) {
  const { isSignedIn, isMod } = useAuth();
  const location = useLocation();

  if (!isSignedIn) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (!isMod) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}
