import { useState } from 'react';

// Native lazy-loading + a skeleton shown until the image actually
// decodes, so a slow signed-S3-URL fetch shows a shaped placeholder
// instead of empty space or a layout jump.
export default function LazyImage({ src, alt, className = '', style, aspectRatio = '1 / 1' }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className={`skeleton ${className}`}
      style={{ aspectRatio, overflow: 'hidden', ...style }}
    >
      {src && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          // The browser's own image drag would otherwise hijack a press
          // on a card — both the mod reorder drag (lib/useDragReorder.js)
          // and any plain click that wanders a pixel. Nothing on the site
          // wants an image dragged out of it.
          draggable={false}
          onLoad={() => setLoaded(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: loaded ? 1 : 0,
            transition: 'opacity 0.3s ease',
          }}
        />
      )}
    </div>
  );
}
