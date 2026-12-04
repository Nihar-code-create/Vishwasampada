import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute, { ModRoute } from './components/ProtectedRoute';
import { bookCartEnabled } from './lib/cartAvailability';
import Home from './pages/Home';
import Login from './pages/Login';
import Signup from './pages/Signup';

// Every non-essential page (lazy) gets its own chunk — a first visit to
// "/" only ever downloads Home + the shared vendor chunk, not Books/
// Gallery/Videos' code too.
const Books = lazy(() => import('./pages/Books'));
const Gallery = lazy(() => import('./pages/Gallery'));
const Videos = lazy(() => import('./pages/Videos'));
const Services = lazy(() => import('./pages/Services'));
const Cart = lazy(() => import('./pages/Cart'));
const Orders = lazy(() => import('./pages/Orders'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Account = lazy(() => import('./pages/Account'));
const Donate = lazy(() => import('./pages/Donate'));
const Users = lazy(() => import('./pages/Users'));
const Revenue = lazy(() => import('./pages/Revenue'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageFallback() {
  return <div className="container" style={{ padding: '60px 20px' }} />;
}

// /bundles/:id is the pretty, shareable form of a bundle link (see
// lib/share.js). It is only an entry point: it hands straight over to
// /books?bundle=:id, which is where the shelf actually lives.
//
// A query parameter rather than its own page because the bundle dialog
// opens *over* the books grid — giving it a second Route would make it a
// different element to React, so opening or closing a bundle would
// remount Books and throw away the grid's search, category and page.
function BundleShareRedirect() {
  const { bundleId } = useParams();
  return <Navigate to={`/books?bundle=${encodeURIComponent(bundleId)}`} replace />;
}

export default function App() {
  return (
    <Layout>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/dashboard" element={<ProtectedRoute><Home dashboard /></ProtectedRoute>} />
          {/* The Foundation's story now lives directly on Home — this just
              keeps the /about URL (shared externally, e.g. viswasampada.com
              links) from dead-ending. */}
          <Route path="/about" element={<Navigate to="/" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          {/* The optional :bookId/:videoId is what a share link from the
              site points at (see lib/share.js): it opens that item's
              dialog on top of the normal page. Kept as ONE route with an
              optional segment rather than two routes rendering the same
              element — two would be distinct elements to React, so
              opening or closing a dialog would remount the page and lose
              the grid's search, category and page.

              Not to be confused with /b/:id and /v/:id, which never reach
              React Router at all: public/_redirects rewrites those to
              share.html, the "open this in the app" landing page. */}
          {/* Browsing is open to everyone — the library, the gallery and
              the video list are a shop window, and a visitor who has to
              sign up before seeing a single cover has no reason to.
              Reading, downloading and watching still require an account:
              each of those actions re-checks and sends a signed-out
              visitor to /login (see the pages' requireSignIn helpers, and
              the authenticated openBook/downloadBook/openVideo routes in
              the Lambda, which are the real enforcement). */}
          <Route path="/books/:bookId?" element={<Books />} />
          <Route path="/bundles/:bundleId" element={<BundleShareRedirect />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/videos/:videoId?" element={<Videos />} />
          <Route path="/services" element={<ProtectedRoute><Services /></ProtectedRoute>} />
          <Route path="/cart" element={bookCartEnabled ? <Cart /> : <Navigate to="/books" replace />} />
          <Route path="/orders" element={<ProtectedRoute><Orders /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
          <Route path="/account" element={<ProtectedRoute><Account /></ProtectedRoute>} />
          <Route path="/donate" element={<Donate />} />
          <Route path="/users" element={<ModRoute><Users /></ModRoute>} />
          <Route path="/revenue" element={<ModRoute><Revenue /></ModRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
