import './BundleShelf.css';

// The three cover books fanned out like a hand of playing cards: all three
// pivot about a single point at their base, so only their tops spread
// apart. Purely decorative, so it is not focusable and carries no alt text
// — the bundle's name and book count sit next to it as real text.
function BundleFan({ coverUrls, title }) {
  // Always lay out three slots so a two-book bundle still reads as a fan
  // rather than a lone cover sitting at an angle.
  const covers = coverUrls.slice(0, 3);
  const angles = covers.length === 1 ? [0] : covers.length === 2 ? [-13, 13] : [-20, 0, 20];

  return (
    <div className="bundle-fan" aria-hidden="true">
      {covers.map((url, i) => (
        <div
          key={url ?? i}
          className="bundle-fan__card"
          style={{ '--angle': `${angles[i]}deg`, zIndex: i === 1 ? 3 : 2 - Math.abs(i - 1) }}
        >
          {url ? <img src={url} alt="" draggable={false} loading="lazy" decoding="async" /> : <span className="bundle-fan__blank">{title?.[0]}</span>}
        </div>
      ))}
    </div>
  );
}

export default function BundleShelf({ bundles, onOpen, isMod, onDelete, deletingId }) {
  if (!bundles || bundles.length === 0) return null;

  return (
    <section className="bundle-shelf" aria-label="Bundle offers">
      <h2 className="bundle-shelf__heading">Bundle Offers</h2>
      <div className="bundle-shelf__list">
        {bundles.map((bundle) => (
          <div key={bundle.id} className="bundle-shelf__slot">
            <article
              className="glass bundle-card"
              role="button"
              tabIndex={0}
              aria-label={`${bundle.title} — ${bundle.bookCount} books`}
              onClick={() => onOpen(bundle)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(bundle);
                }
              }}
            >
              <div className="bundle-card__stage">
                <BundleFan coverUrls={bundle.coverUrls} title={bundle.title} />
              </div>

              <div className="bundle-card__info">
                <h3 className="bundle-card__title">{bundle.title}</h3>
                <p className="bundle-card__prices">
                  {!bundle.freeForMod && bundle.originalPrice != null && (
                    <s className="bundle-card__was">₹{bundle.originalPrice}</s>
                  )}
                  <span className="bundle-card__now">{bundle.freeForMod ? 'Free' : `₹${bundle.price}`}</span>
                </p>
                <p className="bundle-card__count">
                  {bundle.bookCount} {bundle.bookCount === 1 ? 'book' : 'books'}
                </p>
                {bundle.hasAccess && !bundle.freeForMod && <span className="badge bundle-card__owned">Owned</span>}
              </div>
            </article>

            {isMod && (
              <button
                type="button"
                className="bundle-card__delete"
                aria-label={`Delete ${bundle.title}`}
                disabled={deletingId === bundle.id}
                onClick={() => onDelete(bundle)}
              >
                {deletingId === bundle.id ? '…' : '✕'}
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
