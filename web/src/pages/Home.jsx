import { lazy, Suspense, useCallback, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useApiData } from '../lib/useApiData';
import { getGalleryPhotos, getBooks, getVideos, getQuoteOfDay, getServices } from '../lib/api';
import { quoteForDate } from '../../../constants/quotes';
import ServicesGear from '../components/ServicesGear';
import ServicePeek from '../components/ServicePeek';
import Lightbox from '../components/Lightbox';
import logo from '../assets/logo.webp';
import heroHands from '../assets/about/hero-hands.webp';
import founderPortrait from '../assets/about/founder-portrait.webp';
import graduationCapImg from '../assets/Graduation cap.webp';
import bookImg from '../assets/book.webp';
import teacherImg from '../assets/teacher.webp';
import parentingImg from '../assets/parenting.webp';
import wheatImg from '../assets/Wheat.webp';
import './Home.css';

function timeOfDayGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const GlassFolder = lazy(() => import('../components/GlassFolder'));
const GlassBook = lazy(() => import('../components/GlassBook'));
const GlassClapperboard = lazy(() => import('../components/GlassClapperboard'));
const PhantomGallery = lazy(() => import('../components/PhantomGallery'));

// Real content and photography from the Foundation's own site
// (viswasampada.com), re-themed to match this site's paper-and-ink glass look
// instead of its original cream/wood styling. Text and image↔caption
// pairings are taken straight from that site's build output, not rewritten.
const VALUES = ['Self Awareness', 'Moral Values', 'Integrity', 'Love', 'Emotional Balance'];

const HIGHLIGHTS = [
  { icon: '🎓', title: 'Quality Education', desc: 'Comprehensive online classes covering Vedic maths, yoga, meditation, and spiritual teachings.' },
  { icon: '🧡', title: 'Community Care', desc: 'Serving the homeless with blankets and food, reaching those in need with compassion.' },
  { icon: '📢', title: 'Social Awareness', desc: 'Building awareness and creating positive change through education and service.' },
  { icon: '🌾', title: 'Rural Support', desc: 'Providing essential food supplies to communities in rural areas for a month.' },
];

const ACHIEVEMENTS = [
  'Helped secure ₹906 crores for 10,40,000 defrauded victims, as A.P. State Deputy General Secretary, ACAWA.',
  'Arranged ₹5 lakh ex-gratia payments for 143 families of deceased victims.',
  'Worked with 5,000+ teachers and 20,000+ students across schools on emotional and moral development.',
  'Built a generation of emotionally intelligent, morally responsible, mentally strong individuals.',
  'Best Social Service Award — World Human Rights Organisation, 2022.',
  'National Seva Ratna Award — KBR Foundation, 2023.',
  'Honorary Doctorate in Social Service — Global Human Rights Trust, 2024.',
];

const SERVICES = [
  {
    title: 'Children Awareness Programme',
    image: graduationCapImg,
    body: 'Works closely with schools to foster emotional wellness, moral understanding, personality development and healthy social interaction.',
  },
  {
    title: 'Study Skills',
    image: bookImg,
    body: 'Helps students improve their learning techniques, time management and exam preparation strategies.',
  },
  {
    title: 'Friendly Teacher Programme',
    image: teacherImg,
    body: 'Pairs students with approachable mentors who guide their personal and academic growth, so problems get shared, not hidden.',
  },
  {
    title: 'Art of Parenting Workshops',
    image: parentingImg,
    peekTone: 'invert',
    body: 'Helps parents build communication skills, emotional understanding and positive discipline, for a supportive home.',
  },
  {
    title: 'Helping the Poor',
    image: wheatImg,
    body: 'Supports underprivileged communities with essential resources, education and emotional support.',
  },
];

const EDUCATION = ['M.Sc Psychology', 'PG Diploma', 'Guidance & Counselling'];
const SKILLS = [
  'Motivational Trainer',
  'Life Skills Educator',
  'Certified Vedic Maths, Mind Map & NLP Trainer',
  'Memory & Law of Attraction Trainer',
  'Yoga & Meditation Trainer',
];

// GlassFolder's root box (340 x (272 + 54) — see GlassFolder.jsx) isn't
// the same as its *visible* card: the extra 54px of headroom is empty
// space above the folder shape, reserved for its files to lift up into on
// hover/open. GlassBook has no such vertical headroom (its headroom is
// horizontal, to the right), so matching the two components' root heights
// made the boxes the same size but left their visible card shapes
// different heights, with the folder's sitting lower inside its box —
// which is what actually showed up as "not the same size" / misaligned
// edges. Matching the *visible card* heights instead, and pulling the
// folder's root up by its own headroom so that card starts at the same
// row position as the book's, is what actually lines both cards' top and
// bottom edges up.
const FOLDER_WIDTH_MAX = 220;
const FOLDER_WIDTH_MIN = 86;
const SHELF_GAP = 16;

// Size the row by the visible book cover. Its extra 58px of canvas
// holds fanned-out covers and can overlap the gap during the reveal.
const BOOK_TO_FOLDER_RATIO = (230 * 272) / (340 * 220);
// The gear is square and matches the row's height, so it's as wide as
// the folder's visible card is tall.
const GEAR_TO_FOLDER_RATIO = 272 / 340;

// How the shelf packs itself, widest arrangement first: all four cards
// share a row when there's room, and as the viewport narrows it sheds
// the clapperboard, then the gear, onto a second row (the section is
// flex-wrap, so the shed cards keep the same size as the ones above).
const SHELF_ROWS = [
  { min: 740, ratio: 2 + BOOK_TO_FOLDER_RATIO + GEAR_TO_FOLDER_RATIO, gaps: 3 },
  { min: 590, ratio: 2 + BOOK_TO_FOLDER_RATIO, gaps: 2 },
  { min: 0, ratio: 1 + BOOK_TO_FOLDER_RATIO, gaps: 1 },
];

// On a desktop-width shelf the four cards cap out at FOLDER_WIDTH_MAX
// and leave the row with slack, so they get a roomier gap; narrower
// shelves keep the tight one, where every pixel of gap comes straight
// out of the cards. SHELF_WIDE_MIN is set so the wide gap never costs
// any card width: 4 x 220 + 3 x 40 = 920, comfortably inside it.
const SHELF_GAP_WIDE = 40;
const SHELF_WIDE_MIN = 960;

const gapFor = (available) => (available >= SHELF_WIDE_MIN ? SHELF_GAP_WIDE : SHELF_GAP);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function formatMeta(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

// What the Android app has. Taken from the app's own source rather than
// invented, so this doesn't start promising things that aren't there:
// constants/moreFeatures.js (the five tools it calls its unique ones),
// components/AboutPage.js (its own descriptions), GamesPage.js and
// constants/languages.js. Icons are inline paths on a 24-unit grid, the
// same convention as the rest of the page's SVGs.
//
// Career Planner is pulled out above the grid because it is the one
// thing here with no counterpart anywhere else on the site.
const APP_HERO_FEATURE = {
  title: 'Career Planner',
  text: 'Say where you want to get to — "become a software engineer" — and the app lays out the route as a flow chart you can save, rename and come back to. Three levels of depth to generate it at: Vs Basic, Vs Pro and Vs Max.',
  icon: 'M9 20l-5.4 2.3a.5.5 0 0 1-.6-.5V6.2a.5.5 0 0 1 .3-.5L9 3m0 17 6-2.8M9 20V3m6 14.2 5.4 2.3a.5.5 0 0 0 .6-.5V3.7a.5.5 0 0 0-.3-.5L15 1v16.2zM9 3l6 2.8',
};

const APP_FEATURES = [
  {
    title: 'Focus Mode',
    text: 'Put the apps that eat your day behind a daily limit and a PIN only you know.',
    icon: 'M12 3l7.5 3v5.4c0 4.6-3.1 8.4-7.5 9.6-4.4-1.2-7.5-5-7.5-9.6V6zM9 12l2 2 4-4',
  },
  {
    title: 'Screen Time',
    text: 'How long you actually spent in each app today, and the whole week as a graph.',
    icon: 'M12 7v5l3.2 1.9M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  },
  {
    title: 'Water Reminders',
    text: 'Nudges through the day so you stay hydrated, with a real alarm and a sound you pick.',
    icon: 'M12 3s6 6.4 6 10.5a6 6 0 0 1-12 0C6 9.4 12 3 12 3zM9 14.2a3 3 0 0 0 2.6 2.7',
  },
  {
    title: 'Save Electricity',
    text: 'Practical, easy tips to bring your home’s power bill down.',
    icon: 'M13.5 2 4.8 13.2a.5.5 0 0 0 .4.8h5.1l-1.3 8 8.7-11.2a.5.5 0 0 0-.4-.8h-5.1z',
  },
  {
    title: 'Six brain games',
    text: 'Sudoku, Matchsticks, Quick Math, Memory Cards, Word Scramble and Pattern Flash.',
    icon: 'M7 12h4M9 10v4M15.5 11.5h.01M18 14h.01M6 7h12a4 4 0 0 1 4 4v2a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4v-2a4 4 0 0 1 4-4z',
  },
  {
    title: 'The same library, offline',
    text: 'Every e-book and video you own here, downloaded to read and watch without a signal.',
    icon: 'M4 5c3-1 7-1 8 1 1-2 5-2 8-1v13c-3-1-7-1-8 1-1-2-5-2-8-1zM12 6v13',
  },
  {
    title: 'Gallery',
    text: 'Photos worth keeping, all organised in one place.',
    icon: 'M4 5h16v14H4zM4 15.5l4.5-4.5 4 4 3-2.5L20 16M15.5 8.5h.01',
  },
  {
    title: 'Talk to a psychologist',
    text: 'Write privately, and someone from the team gets back to you after reading it.',
    icon: 'M21 12a8 8 0 1 1-3.1-6.3M8 11h.01M12 11h.01M16 11h.01M4 20l1.6-3.6',
  },
  {
    title: 'Daily quote and a reading streak',
    text: 'A thought each morning, and a streak that counts the days you kept coming back.',
    icon: 'M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.4l6-.8z',
  },
  {
    title: 'Gifts and rewards',
    text: 'Scratch cards and surprises from the team, waiting in your account.',
    icon: 'M3 11h18v10H3zM3 7h18v4H3zM12 7v14M12 7S10.5 3 8 3a2.5 2.5 0 0 0 0 5m4-1s1.5-4 4-4a2.5 2.5 0 0 1 0 5',
  },
  {
    title: 'Notices',
    text: 'Announcements and new publications reach you as they happen.',
    icon: 'M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6M10.5 20a2 2 0 0 0 3 0',
  },
  {
    title: 'Five languages',
    text: 'English, తెలుగు, हिन्दी, தமிழ் and ಕನ್ನಡ — the whole interface, not just the content.',
    icon: 'M3 6h11M8 4v2c0 4-2.2 7.3-5 9M6.5 11c1.4 2.4 3.6 4.1 6 5M13 20l4.2-10L21.5 20M14.8 16.5h5.4',
  },
];

export default function Home({ dashboard = false }) {
  const { isSignedIn, profile, session } = useAuth();
  const navigate = useNavigate();
  const showDashboard = isSignedIn && dashboard;
  const { data: galleryData } = useApiData(showDashboard ? 'gallery' : null, () => getGalleryPhotos(), { ttlMs: 30_000 });
  const { data: booksData } = useApiData(showDashboard ? 'books' : null, () => getBooks(), { ttlMs: 30_000 });
  const { data: videosData, error: videosError } = useApiData(showDashboard ? 'videos' : null, getVideos, { ttlMs: 30_000 });
  const { data: quoteData } = useApiData(showDashboard ? 'quote-of-day' : null, getQuoteOfDay);
  const { data: servicesData } = useApiData(showDashboard ? 'services' : null, getServices, { ttlMs: 30_000 });
  const directorQuote = quoteData?.quote;
  const quote = directorQuote
    ? { text: directorQuote.text, author: [directorQuote.displayName, directorQuote.schoolName].filter(Boolean).join(', ') }
    : quoteForDate();
  const photos = galleryData?.photos ?? [];
  const books = booksData?.books ?? [];
  const firstName = (profile?.fullName || profile?.full_name || session?.user?.email || 'there').split(/[\s@]/)[0];

  const shelfObserverRef = useRef(null);
  const [folderWidth, setFolderWidth] = useState(FOLDER_WIDTH_MAX);
  const [shelfGap, setShelfGap] = useState(SHELF_GAP);

  // Size every card off the widest arrangement that fits (see
  // SHELF_ROWS); the rest wrap.
  const setShelfRef = useCallback((node) => {
    shelfObserverRef.current?.disconnect();
    shelfObserverRef.current = null;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const available = entries[0]?.contentRect.width;
      if (!available) return;
      const row = SHELF_ROWS.find((r) => available >= r.min) ?? SHELF_ROWS[SHELF_ROWS.length - 1];
      const gap = gapFor(available);
      const ideal = Math.floor((available - row.gaps * gap) / row.ratio);
      setShelfGap(gap);
      setFolderWidth(clamp(ideal, FOLDER_WIDTH_MIN, FOLDER_WIDTH_MAX));
    });
    observer.observe(node);
    shelfObserverRef.current = observer;
  }, []);

  const folderScale = folderWidth / 340;
  const folderVisibleHeight = 272 * folderScale;
  const folderHeadroomShift = 54 * folderScale;
  const bookHeadroomShift = (58 * folderVisibleHeight) / 220;
  const clapperboardPlaceholder = (
    <div className="home__clapperboard-placeholder" style={{ width: folderWidth, height: folderVisibleHeight }} />
  );

  const [folderOpen, setFolderOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [bookOpen, setBookOpen] = useState(false);
  // Title of the service card the pointer is over — drives ServicePeek.
  const [peekedService, setPeekedService] = useState(null);
  const galleryTimer = useRef(null);
  const bookTimer = useRef(null);

  // The folder's own fan-out plays first (see GlassFolder's data-open CSS
  // state); PhantomGallery — "the rest of the images" — takes over a beat
  // later, fading in as the rest of the page fades out (see
  // .home__content--hidden), rather than popping in instantly on top of
  // the folder's own animation.
  //
  // Deliberately one-directional: opening the folder schedules the
  // gallery, but the folder closing again is NOT treated as a signal to
  // close the gallery. GlassFolder closes itself on any pointerdown
  // outside its own DOM subtree — and PhantomGallery's full-screen
  // overlay lives outside it — so every click inside the open gallery
  // (including just clicking a photo) would otherwise cascade into
  // closing the whole thing. Only the gallery's own close button/Escape
  // (closeGallery, below) exits it.
  const handleFolderOpenChange = useCallback((next) => {
    setFolderOpen(next);
    if (next) {
      clearTimeout(galleryTimer.current);
      galleryTimer.current = setTimeout(() => setGalleryOpen(true), 550);
    }
  }, []);

  const closeGallery = useCallback(() => {
    setGalleryOpen(false);
    setFolderOpen(false);
  }, []);

  // Same handoff shape as the folder, but there's no in-page immersive
  // view to open into — it just navigates to the real Books page once the
  // cover's fan-out has had a moment to play.
  const handleBookOpenChange = useCallback(
    (next) => {
      setBookOpen(next);
      if (next) {
        clearTimeout(bookTimer.current);
        bookTimer.current = setTimeout(() => navigate('/books'), 550);
      }
    },
    [navigate]
  );

  const folderFiles = photos.slice(0, 4).map((p) => ({
    name: 'Photo',
    meta: formatMeta(p.createdAt),
    image: p.url,
  }));

  return (
    <div className="home">
      <div className={`home__content ${galleryOpen ? 'home__content--hidden' : ''}`}>
        {!showDashboard ? (
          <>
            <div className="container about">
              <div className="about__hero">
                <img src={heroHands} alt="Vishwasampada Foundation" className="about__hero-image" loading="lazy" decoding="async" />
              </div>

              <div className="home__hero-cta">
                {isSignedIn ? (
                  <Link to="/dashboard" className="btn btn-fluid-glass btn-accent-quiet">
                    Go to dashboard
                  </Link>
                ) : (
                  <Link to="/login" className="btn btn-fluid-glass btn-accent-quiet">
                    Sign in / Sign up to get more features
                  </Link>
                )}
              </div>

              <div className="about__intro">
                <span className="badge">Reg No. 122/2021 · Guntur, Andhra Pradesh, India</span>
                <h1 className="about__title">Vishwasampada Welfare Foundation</h1>
                <p className="about__quote">"యదభావం తద్భవతి"</p>
                <div className="about__values">
                  {VALUES.map((v) => (
                    <span key={v} className="about__value-pill">
                      {v}
                    </span>
                  ))}
                </div>
              </div>

              <div className="about__section">
                <h2 className="about__heading">Welcome to Vishwasampada Welfare Foundation</h2>
                <p className="about__text about__welcome-text">
                  We are dedicated to creating lasting positive impact through holistic education and
                  compassionate community service. Our mission is to empower individuals and uplift
                  communities through knowledge, awareness, and direct support.
                </p>
                <div className="grid grid-cards">
                  {HIGHLIGHTS.map((h) => (
                    <div key={h.title} className="glass glass-panel about__highlight">
                      <span className="about__highlight-icon">{h.icon}</span>
                      <h3>{h.title}</h3>
                      <p className="text-grey">{h.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="about__mission-row">
                <div className="glass glass-panel about__card about__mission">
                  <p className="about__text">
                    Vishwasampada Foundation is dedicated to nurturing the holistic growth of everyone
                    by strengthening the pillars of Self-Awareness, Moral Values, Integrity, Love, and
                    Emotional Balance. We believe that true education shapes character, emotional
                    strength, and the mindset needed to lead a meaningful life.
                  </p>
                  <p className="about__text">
                    Our foundation helps everyone understand who they are, make responsible decisions,
                    and build relationships based on empathy, respect, and trust. Through interactive
                    sessions, value-based learning, and practical applications, we guide students to
                    become confident, emotionally balanced, and ethically grounded individuals.
                  </p>
                  <p className="about__text">
                    With a mission to build strong character, create value-driven future citizens, and
                    improve emotional and moral intelligence, Vishwasampada Foundation stands committed
                    to shaping the next generation with clarity, compassion, and confidence.
                  </p>
                </div>
                <img src={logo} alt="" aria-hidden="true" className="about__logo" loading="lazy" decoding="async" />
              </div>

              <div className="about__section">
                <h2 className="about__heading">Our Achievements</h2>
                <ul className="about__list">
                  {ACHIEVEMENTS.map((a) => (
                    <li key={a} className="glass about__list-item">
                      {a}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="about__section">
                <h2 className="about__heading">Our Services</h2>
                <div className="grid grid-cards">
                  {SERVICES.map((s) => (
                    <div
                      key={s.title}
                      className="glass glass-panel about__service"
                      onMouseEnter={() => setPeekedService(s.title)}
                      // Guarded so the card being left can't clear a peek the
                      // pointer has already handed to the next card.
                      onMouseLeave={() => setPeekedService((t) => (t === s.title ? null : t))}
                    >
                      <h3>{s.title}</h3>
                      <p className="text-grey">{s.body}</p>
                    </div>
                  ))}
                </div>
                <ServicePeek services={SERVICES} activeTitle={peekedService} />
              </div>

              <div className="glass glass-panel about__card about__founder">
                <img src={founderPortrait} alt="Dr. B V. Chandra Sekhar Rao" className="about__founder-photo" loading="lazy" decoding="async" />
                <div className="about__founder-body">
                  <span className="badge">FOUNDER</span>
                  <h2 className="about__heading">Dr. B V. Chandra Sekhar Rao</h2>
                  <p className="text-accent about__founder-role">Psychologist &amp; Counselor</p>
                  <p className="about__text">
                    Dr. B V. Chandra Sekhar Rao is a distinguished psychologist and counselor with a
                    deep commitment to human development and value-based education. His leadership has
                    been the driving force behind the impactful programs and initiatives of
                    Vishwasampada Foundation.
                  </p>
                  <div className="about__founder-grid">
                    <div>
                      <h4>Education</h4>
                      <ul className="about__plain-list">
                        {EDUCATION.map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4>Skills</h4>
                      <ul className="about__plain-list">
                        {SKILLS.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              <div className="glass glass-panel about__card about__contact">
                <h2 className="about__heading">Get in Touch</h2>
                <p className="about__text">
                  Vishwam Counseling Centre, near Anjaneyaswamy Temple, Amaravati, Guntur, Andhra
                  Pradesh
                </p>
                <p className="about__text">
                  <a className="text-accent" href="tel:+919441386139">
                    +91 94413 86139
                  </a>{' '}
                  ·{' '}
                  <a className="text-accent" href="mailto:vishwasampada21@gmail.com">
                    vishwasampada21@gmail.com
                  </a>
                </p>
                <div className="about__contact-actions">
                  <a className="btn btn-accent" href="https://wa.me/919441386139" target="_blank" rel="noreferrer">
                    Chat on WhatsApp
                  </a>
                  <a className="btn btn-glass" href="https://www.viswasampada.com" target="_blank" rel="noreferrer">
                    Visit our full site & donate ↗
                  </a>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="home__dashboard">
            <section className="container home__greeting">
              <h1>
                {timeOfDayGreeting()}, <span className="text-accent">{firstName}</span>
              </h1>
              <section className="glass glass-panel home__daily-quote">
                <h2>Today's quote</h2>
                <blockquote>“{quote.text}”</blockquote>
                <p>— {quote.author}</p>
              </section>
            </section>

            <section ref={setShelfRef} className="container home__shelf" style={{ gap: shelfGap }}>
              {folderFiles.length > 0 && (
                <Suspense fallback={<div className="home__folder-placeholder" style={{ width: folderWidth, height: folderVisibleHeight }} />}>
                  <GlassFolder
                    label="Images"
                    tone="dark"
                    art="clayRough"
                    seed={5}
                    width={folderWidth}
                    files={folderFiles}
                    action="none"
                    open={folderOpen}
                    onOpenChange={handleFolderOpenChange}
                    style={{ marginTop: -folderHeadroomShift }}
                  />
                </Suspense>
              )}
              {books.length > 0 && (
                <Suspense fallback={<div className="home__book-placeholder" style={{ width: folderWidth * BOOK_TO_FOLDER_RATIO, height: folderVisibleHeight }} />}>
                  <GlassBook
                    label="Books"
                    tone="dark"
                    art="clayRough"
                    seed={11}
                    height={folderVisibleHeight}
                    className="home__shelf-book"
                    style={{ marginRight: -bookHeadroomShift }}
                    books={books}
                    open={bookOpen}
                    onOpenChange={handleBookOpenChange}
                  />
                </Suspense>
              )}
              <Suspense fallback={clapperboardPlaceholder}>
                {videosData || videosError ? (
                  <GlassClapperboard width={folderWidth} height={folderVisibleHeight} videos={videosData?.videos} />
                ) : clapperboardPlaceholder}
              </Suspense>
              <ServicesGear services={servicesData?.services} size={folderVisibleHeight} />
            </section>

            <section className="container home__app" aria-labelledby="app-soon-heading">
              <div className="glass glass-panel home__app-panel">
                <div className="home__app-head">
                  <img className="home__app-logo" src={logo} alt="Vishwasampada" width="72" height="72" loading="lazy" decoding="async" />
                  <div>
                    <p className="home__app-kicker">Vishwasampada for Android</p>
                    <h2 id="app-soon-heading">App coming soon!!</h2>
                    <p className="home__app-sub">
                      Everything on this dashboard, in your pocket — and a few things only the app can do.
                    </p>
                  </div>
                </div>

                <div className="home__app-hero">
                  <span className="home__app-hero-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d={APP_HERO_FEATURE.icon} />
                    </svg>
                  </span>
                  <div>
                    <p className="home__app-hero-tag">Only in the app</p>
                    <h3>{APP_HERO_FEATURE.title}</h3>
                    <p className="home__app-hero-text">{APP_HERO_FEATURE.text}</p>
                  </div>
                </div>

                <ul className="home__app-features">
                  {APP_FEATURES.map((feature) => (
                    <li key={feature.title}>
                      <span className="home__app-feature-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                          <path d={feature.icon} />
                        </svg>
                      </span>
                      <div>
                        <h3>{feature.title}</h3>
                        <p>{feature.text}</p>
                      </div>
                    </li>
                  ))}
                </ul>

                <p className="home__app-note">
                  Your account, purchases and reading progress carry straight over — there is nothing to set up again.
                </p>
              </div>
            </section>
          </div>
        )}
      </div>

      {galleryOpen && (
        <Suspense fallback={null}>
          <PhantomGallery photos={photos} onClose={closeGallery} onImageClick={(_src, i) => setLightboxIndex(i)} />
        </Suspense>
      )}
      <Lightbox
        items={photos.map((p) => p.url)}
        index={lightboxIndex}
        alt="Gallery photo"
        onIndexChange={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
