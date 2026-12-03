import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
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
          <Route path="/books/:bookId?" element={<ProtectedRoute><Books /></ProtectedRoute>} />
          <Route path="/gallery" element={<ProtectedRoute><Gallery /></ProtectedRoute>} />
          <Route path="/videos/:videoId?" element={<ProtectedRoute><Videos /></ProtectedRoute>} />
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
