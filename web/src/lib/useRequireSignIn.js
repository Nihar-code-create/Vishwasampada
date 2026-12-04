import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

// Browsing the library, the gallery and the video list is open to
// everyone (see the /public/* routes in the Lambda). Consuming any of it
// — reading, downloading, watching, buying, adding to the cart — is not.
//
// Wrap those actions with this and a signed-out visitor is sent to
// /login with the page they were on remembered in `state.from`, exactly
// the way ProtectedRoute does it, so postAuthPath lands them back here
// afterwards — query string and all, which is what makes a shared
// /bundles/:id link survive the round trip.
//
// Returns true when the caller should stop, so a call site reads as an
// ordinary guard clause:
//
//     if (requireSignIn()) return;
//
// This is a prompt, not a security boundary: every one of those actions
// is an authenticated endpoint server-side, and that is what actually
// enforces it. All this does is turn a 401 the visitor can't act on into
// a sign-in page they can.
export function useRequireSignIn() {
  const { isSignedIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  return useCallback(() => {
    if (isSignedIn) return false;
    navigate('/login', { state: { from: location } });
    return true;
  }, [isSignedIn, navigate, location]);
}
