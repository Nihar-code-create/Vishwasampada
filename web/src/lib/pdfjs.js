// pdf.js, loaded on demand. It is by far the heaviest thing on the site
// (a ~460 KB main bundle plus a ~1.3 MB worker), and only the in-page
// book reader ever needs it, so nothing is imported until the first book
// is actually opened — see components/BookReaderModal.jsx.
//
// The worker is pulled in with `?url` so Vite fingerprints and serves it
// like any other asset instead of us hard-coding a CDN path that would
// silently drift out of sync with the installed version. The cMap and
// standard-font directories are copied out of the package by the
// pdfjsAssets() plugin in vite.config.js and served from /pdfjs/, which
// is what lets a PDF that leans on the 14 standard fonts (or a CID font
// with a predefined CMap) render its text instead of dropping glyphs.
let libPromise = null;

export const PDFJS_CMAP_URL = '/pdfjs/cmaps/';
export const PDFJS_STANDARD_FONT_URL = '/pdfjs/standard_fonts/';

export function loadPdfjs() {
  if (!libPromise) {
    libPromise = (async () => {
      const [pdfjs, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })().catch((err) => {
      // Don't cache a failed load — a flaky network shouldn't permanently
      // break the reader for the rest of the session.
      libPromise = null;
      throw err;
    });
  }
  return libPromise;
}
