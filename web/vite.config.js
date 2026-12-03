import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer';

// pdf.js needs two data directories at runtime to render text that isn't
// fully self-contained: `cmaps` (predefined CMaps for CID fonts) and
// `standard_fonts` (substitutes for the 14 PDF base fonts when a file
// doesn't embed them). They ship inside pdfjs-dist as loose files rather
// than importable modules, so neither Vite's graph nor public/ picks them
// up on its own. This serves them from node_modules in dev and copies
// them into dist on build, under the /pdfjs/ prefix src/lib/pdfjs.js
// points at — so nothing has to be vendored into the repo and they can
// never drift from the installed pdfjs-dist version.
function pdfjsAssets() {
  const require = createRequire(import.meta.url);
  const pkgRoot = join(require.resolve('pdfjs-dist/package.json'), '..');
  const DIRS = ['cmaps', 'standard_fonts'];

  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const rel = decodeURIComponent((req.url || '').split('?')[0]).replace(/^\/+/, '');
        // Only ever reaches flat filenames inside the two known
        // directories, so a crafted URL can't walk out of the package.
        if (!/^(cmaps|standard_fonts)\/[\w.-]+$/.test(rel)) return next();
        try {
          res.setHeader('Content-Type', 'application/octet-stream');
          res.end(readFileSync(join(pkgRoot, rel)));
        } catch {
          next();
        }
      });
    },
    generateBundle() {
      for (const dir of DIRS) {
        for (const name of readdirSync(join(pkgRoot, dir))) {
          this.emitFile({
            type: 'asset',
            fileName: `pdfjs/${dir}/${name}`,
            source: readFileSync(join(pkgRoot, dir, name)),
          });
        }
      }
    },
  };
}

// Performance-oriented build config:
// - ViteImageOptimizer compresses every raster/svg asset at build time
//   (lossless-ish defaults) so nobody has to remember to run tinypng by hand.
// - manualChunks splits the big, rarely-changing vendor bundle (react/
//   react-dom/react-router) away from app code, so a deploy that only
//   touches app code doesn't bust the vendor chunk's long-lived cache.
// - Route components are still loaded with React.lazy() in src/App.jsx,
//   which is what actually gives each page its own chunk.
export default defineConfig({
  plugins: [
    react(),
    pdfjsAssets(),
    ViteImageOptimizer({
      png: { quality: 75 },
      jpeg: { quality: 75 },
      jpg: { quality: 75 },
      // Higher than the raster defaults on purpose: the source images are
      // already WebP, encoded once at 86. Re-encoding them at 75 here would
      // be a second lossy pass over an already-lossy file, which shows up
      // as mush in gradients long before it saves anything worth having.
      webp: { quality: 85 },
      svg: {
        multipass: true,
      },
    }),
  ],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react-router-dom') || id.includes('node_modules/react-dom') || id.includes('node_modules/react/')) {
            return 'vendor';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
  },
});
