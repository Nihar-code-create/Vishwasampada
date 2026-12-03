import LazyImage from './LazyImage';
import './BookCover.css';

// A book rather than a photograph. The cover art used to be stretched to
// fill the whole card; here it is the *front board* of a 2D book that
// stands inside the card — a dark spine down the left edge, stacked page
// edges showing along the right, and the art sitting on the board between
// them with the board's own shadow under it.
//
// Purely presentational: the shape is CSS, the only image is still the
// book's own coverUrl.
export default function BookCover({ src, alt, children }) {
  return (
    <div className="bookcover">
      <div className="bookcover__book">
        <span className="bookcover__pages" aria-hidden="true" />
        <div className="bookcover__board">
          <LazyImage src={src} alt={alt} aspectRatio="1 / 1.42" />
          {/* The hinge shadow where the board meets the spine, and the
              sheen across the board. Both sit over the art. */}
          <span className="bookcover__hinge" aria-hidden="true" />
          <span className="bookcover__sheen" aria-hidden="true" />
        </div>
        <span className="bookcover__spine" aria-hidden="true" />
      </div>
      {children}
    </div>
  );
}
