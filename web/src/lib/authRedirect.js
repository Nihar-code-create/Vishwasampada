// Where to send someone once they finish signing in or signing up.
//
// ProtectedRoute parks the location it turned away in `state.from` (a
// full location object), and both auth pages hand that straight back
// here. Reading only `from.pathname` \u2014 as Login used to \u2014 silently
// dropped any query string or hash, which matters now that a shared
// book/video link can carry one; the whole point of the round trip is
// that the visitor lands on exactly the dialog they clicked.
//
// Signup gets the same treatment via the `state` the "Create an account"
// link forwards, so someone who arrives on a shared link with no account
// still ends up at the content instead of the home page.
export function postAuthPath(location) {
  const from = location?.state?.from;
  if (!from?.pathname) return '/';
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
}
