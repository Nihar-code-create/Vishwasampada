import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationsContext';
import { useCart } from '../contexts/CartContext';
import { bookCartEnabled } from '../lib/cartAvailability';
import ChromeArcs from './ChromeArcs';
import SatinBackground from './SatinBackground';
import Avatar from './Avatar';
import LiquidGlassFilters from './LiquidGlassFilters';
import logo from '../assets/logo.webp';
import './Layout.css';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/books', label: 'Books' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/videos', label: 'Videos' },
  { to: '/services', label: 'Services' },
  { to: '/donate', label: 'Donate' },
];

// Appended to the nav only for mods — the same two tools the app keeps
// behind its Settings page.
const MOD_NAV_LINKS = [
  { to: '/users', label: 'Users' },
  { to: '/revenue', label: 'Revenue' },
];

// Live answer to a media query, so the backdrop can switch if a window
// is resized across the breakpoint rather than only at first paint.
function useMediaQuery(query) {
  const [matches, setMatches] = useState(
    () => typeof matchMedia === 'function' && matchMedia(query).matches
  );

  useEffect(() => {
    if (typeof matchMedia !== 'function') return undefined;
    const mql = matchMedia(query);
    const onChange = (e) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}

// Tracks the active NavLink's on-screen rect and drives the floating pill
// behind it — Layout.css transitions transform/width with an ease curve, so
// setting a new target rect here just glides the pill over rather than
// teleporting it. Measures real DOM rects rather than computing an
// index-based offset so it stays correct regardless of label width,
// wrapping, or font loading.
function useNavIndicator(navRef, routeKey) {
  const [rect, setRect] = useState(null);
  const hasRectRef = useRef(false);

  const measure = () => {
    const nav = navRef.current;
    const active = nav?.querySelector('.nav__link--active');
    if (!nav || !active) return null;
    const navBox = nav.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    return { left: box.left - navBox.left, top: box.top - navBox.top, width: box.width, height: box.height };
  };

  useLayoutEffect(() => {
    const next = measure();
    // Landed on a page with no matching tab (login, cart, account, a
    // content detail view, …) — hide the pill instead of leaving it
    // frozen over whichever tab it last sat on.
    hasRectRef.current = !!next;
    setRect(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  useEffect(() => {
    const onResize = () => {
      if (!hasRectRef.current) return;
      setRect(measure());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return rect;
}

export default function Layout({ children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { isSignedIn, isMod, profile, session, signOut } = useAuth();
  const { unreadCount } = useNotifications();
  const { itemCount } = useCart();
  const navigate = useNavigate();
  const navRef = useRef(null);
  const location = useLocation();
  const indicatorRect = useNavIndicator(navRef, location.pathname);

  const closeMenu = () => setMenuOpen(false);

  // Stop the page scrolling behind the open drawer — it's a modal panel,
  // not just a dropdown.
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  const isHome = location.pathname === '/';
  // The arcs are a WebGL shader running a frame loop for as long as the
  // page is open. On a phone that is the single most expensive thing on
  // the site, for a backdrop nobody is looking at, so small screens get
  // the three-gradient satin everything else uses. Matched on width
  // rather than on a touch flag: a touchscreen laptop can afford it.
  const smallScreen = useMediaQuery('(max-width: 860px)');

  return (
    <div className="app-shell">
      <LiquidGlassFilters />
      {/* The arcs are the home page's own statement, and the only place
          that pays for the shader. Everywhere else gets the brushed-satin
          backdrop, which is three CSS gradients and costs nothing. */}
      {isHome && !smallScreen ? (
        // intensity dials back the iridescent streaks and rim glints only --
        // the black chrome itself is untouched. At full strength they cut
        // straight through the hero headline.
        <ChromeArcs className="chrome-arcs-backdrop" label="" intensity={0.45} />
      ) : (
        <SatinBackground />
      )}

      <header className="header">
        <div className="header__backdrop" />
        <div className="container header__bar">
          <Link to="/" className="header__brand" onClick={closeMenu}>
            <img src={logo} alt="Vishwasampada" className="header__logo" />
            <span>Vishwasampada</span>
          </Link>

          <nav ref={navRef} className={`nav ${menuOpen ? 'nav--open' : ''}`}>
            {indicatorRect && (
              <span
                className="nav__indicator"
                style={{
                  transform: `translate(${indicatorRect.left}px, ${indicatorRect.top}px)`,
                  width: indicatorRect.width,
                  height: indicatorRect.height,
                }}
                aria-hidden="true"
              />
            )}
            {(isMod ? [...NAV_LINKS, ...MOD_NAV_LINKS] : NAV_LINKS).map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) => `nav__link ${isActive ? 'nav__link--active' : ''}`}
                onClick={closeMenu}
                end={link.to === '/'}
              >
                {link.label}
              </NavLink>
            ))}
            <div className="nav__mobile-actions">
              {isSignedIn ? (
                <button
                  className="btn btn-glass"
                  onClick={() => {
                    signOut();
                    closeMenu();
                    navigate('/');
                  }}
                >
                  Sign out
                </button>
              ) : (
                <Link to="/login" className="btn btn-accent" onClick={closeMenu}>
                  Sign in
                </Link>
              )}
            </div>
          </nav>
          <div className={`nav-scrim ${menuOpen ? 'nav-scrim--open' : ''}`} onClick={closeMenu} />

          <div className="header__actions">
            {isSignedIn && (
              <Link to="/notifications" className="icon-btn" aria-label="Notifications">
                <BellIcon />
                {unreadCount > 0 && <span className="icon-btn__badge">{unreadCount > 9 ? '9+' : unreadCount}</span>}
              </Link>
            )}
            {bookCartEnabled && (
              <Link to="/cart" className="icon-btn" aria-label="Cart">
                <CartIcon />
                {itemCount > 0 && <span className="icon-btn__badge">{itemCount > 9 ? '9+' : itemCount}</span>}
              </Link>
            )}
            {isSignedIn ? (
              <Link to="/account" className="header__avatar" aria-label="Account">
                <Avatar profile={profile} email={session?.user?.email} size={38} />
              </Link>
            ) : (
              <Link to="/login" className="btn btn-accent header__cta">
                Sign in
              </Link>
            )}
            <button
              className="header__burger"
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>

      <main className="main">{children}</main>

      <footer className="footer">
        <div className="container footer__bar">
          <p className="text-grey">© {new Date().getFullYear()} Vishwasampada. All rights reserved.</p>
          {/* Same destination the app's About page credits (NOKTO_URL in
              components/AboutPage.js). Opens in its own tab, as every
              other off-site link here does. */}
          <a className="footer__credit" href="https://www.nokto.in" target="_blank" rel="noreferrer noopener">
            Website made by <strong>NOKTO</strong>
          </a>
          <div className="footer__links">
            <a href="/privacy-policy.html">Privacy Policy</a>
            <a href="/terms-and-conditions.html">Terms &amp; Conditions</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function CartIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  );
}
