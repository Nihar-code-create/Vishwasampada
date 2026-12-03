import { useEffect, useState } from 'react';

const ROOT_DIR_NAME = 'vishwasampada-media-cache';

// Imported lazily — same reasoning as elsewhere in this codebase: this
// native module only exists once the app has been rebuilt with it
// included, and a top-level import would crash older builds.
async function loadFileSystem() {
  try {
    return { FS: await import('expo-file-system'), error: null };
  } catch {
    return { FS: null, error: new Error('File system unavailable') };
  }
}

function extensionFromUrl(url) {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.[a-zA-Z0-9]{1,8}$/);
    return match ? match[0] : '';
  } catch {
    return '';
  }
}

// Resolves the local File a given category+id+remoteUrl would live at
// (creating the containing directory if needed) — shared by getCachedUri
// and isCachedLocally so both always agree on exactly the same path.
async function resolveCacheFile({ category, id, remoteUrl }) {
  const { FS, error } = await loadFileSystem();
  if (error) return null;
  const { Directory, File, Paths } = FS;
  const dir = new Directory(Paths.document, ROOT_DIR_NAME, category);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return { File, file: new File(dir, `${id}${extensionFromUrl(remoteUrl)}`) };
}

// Caches a remote file (gallery photo, video/book cover, alarm sound, a
// book's own PDF — anything S3-signed-URL-backed) to a stable local path
// under the app's own document directory, keyed by a stable id rather
// than the URL itself — these URLs are presigned and expire (typically
// within an hour), so a cache keyed on the URL string would miss every
// time the URL rotates. First call downloads and returns the local
// file's uri; every later call for the same category+id returns instantly
// from disk, no network. Falls back to the remote URL untouched if
// caching fails for any reason, so a broken cache never breaks
// display/playback. If the cached file is ever deleted (cache cleared,
// reinstall), the next call simply re-downloads it from `remoteUrl`.
export async function getCachedUri({ category, id, remoteUrl }) {
  if (!remoteUrl || !id) return remoteUrl;
  try {
    const resolved = await resolveCacheFile({ category, id, remoteUrl });
    if (!resolved) return remoteUrl;
    const { File, file } = resolved;
    if (file.exists) return file.uri;
    try {
      const downloaded = await File.downloadFileAsync(remoteUrl, file, { idempotent: true });
      if (!downloaded.size) {
        downloaded.delete();
        return remoteUrl;
      }
      return downloaded.uri;
    } catch (downloadError) {
      // A dropped connection or killed app mid-download leaves a partial
      // file behind on disk even though the promise rejects — without this
      // cleanup, every later call sees `file.exists === true` and serves
      // that corrupted file forever instead of ever retrying the download.
      if (file.exists) file.delete();
      throw downloadError;
    }
  } catch {
    return remoteUrl;
  }
}

// Like getCachedUri, but never downloads — resolves to the local uri only
// if it's already sitting on disk from a previous getCachedUri call, or
// null otherwise. Lets a caller switch to the cached copy the instant
// it's available without ever risking a slow first-time download swapping
// what's on screen out from under the user later (see PDFViewerModal).
export async function isCachedLocally({ category, id, remoteUrl }) {
  if (!remoteUrl || !id) return null;
  try {
    const resolved = await resolveCacheFile({ category, id, remoteUrl });
    if (!resolved?.file.exists) return null;
    if (!resolved.file.size) {
      // Leftover zero-byte file from a download that failed before this
      // function cleaned up after itself — treat it as not cached.
      resolved.file.delete();
      return null;
    }
    return resolved.file.uri;
  } catch {
    return null;
  }
}

// Deletes a cached file if one exists, so the next getCachedUri/
// isCachedLocally call re-downloads from scratch instead of reusing it.
// For a caller (e.g. a PDF/video viewer) that hit a render/playback error
// on a locally-cached file and wants to self-heal rather than stay stuck
// on a corrupted copy forever.
export async function clearCachedFile({ category, id, remoteUrl }) {
  try {
    const resolved = await resolveCacheFile({ category, id, remoteUrl });
    if (resolved?.file.exists) resolved.file.delete();
  } catch {
    // no-op
  }
}

async function loadLegacyFileSystem() {
  try {
    return { FS: await import('expo-file-system/legacy'), error: null };
  } catch {
    return { FS: null, error: new Error('File system unavailable') };
  }
}

// category+id -> in-progress download entry. Lets a second caller for the
// same file (e.g. a book closed and reopened before its first download
// finished) attach to the one already running instead of starting a second
// writer at the same destination path — two concurrent downloads racing
// to write the same file is what was producing "corrupted" PDFs.
const inFlightDownloads = new Map();

function startDownload(key, category, id, remoteUrl) {
  const entry = { remoteUrl, subscribers: new Set(), resumable: null };
  entry.promise = (async () => {
    try {
      const { FS: FSLegacy, error: legacyError } = await loadLegacyFileSystem();
      if (legacyError) return remoteUrl;
      const resolved = await resolveCacheFile({ category, id, remoteUrl });
      if (!resolved) return remoteUrl;
      const { file } = resolved;
      entry.resumable = FSLegacy.createDownloadResumable(remoteUrl, file.uri, {}, (data) => {
        const fraction =
          data.totalBytesExpectedToWrite > 0
            ? data.totalBytesWritten / data.totalBytesExpectedToWrite
            : null;
        entry.subscribers.forEach((fn) => fn(fraction));
      });
      // Resolves to `undefined` (not a rejection) when cancelAsync() was
      // called on it — see cancel() below.
      const result = await entry.resumable.downloadAsync();
      // A signed URL that expired between presigning and this request
      // comes back as a non-2xx response whose body (an XML error, not a
      // PDF) still gets written to disk — so a 2xx check matters just as
      // much as the size check for catching a bad download.
      const ok = result && result.status >= 200 && result.status < 300 && file.exists && file.size;
      if (!ok) {
        if (file.exists) file.delete();
        return result ? remoteUrl : null;
      }
      return file.uri;
    } catch {
      return remoteUrl;
    } finally {
      if (inFlightDownloads.get(key) === entry) inFlightDownloads.delete(key);
    }
  })();
  inFlightDownloads.set(key, entry);
  return entry;
}

// Like getCachedUri, but reports real byte-level progress (0..1, or null
// while the server's Content-Length is unknown) and can be cancelled
// mid-flight — for a viewer (PDFViewerModal) that wants an accurate
// progress bar instead of react-native-pdf's own indeterminate spinner,
// and wants closing mid-download to actually stop the transfer rather
// than leave it running unobserved.
//
// Returns `{ promise, cancel }`. `promise` resolves to the local file's
// uri on success, the untouched `remoteUrl` if caching failed for any
// reason (download error, bad status, empty file — never breaks display,
// same contract as getCachedUri), or `null` if the download was actually
// cancelled (every subscriber walked away before it finished).
export function downloadWithProgress({ category, id, remoteUrl, onProgress }) {
  const key = `${category}/${id}`;
  const existing = inFlightDownloads.get(key);
  const entry = existing && existing.remoteUrl === remoteUrl ? existing : startDownload(key, category, id, remoteUrl);
  if (onProgress) entry.subscribers.add(onProgress);
  return {
    promise: entry.promise,
    cancel: () => {
      if (onProgress) entry.subscribers.delete(onProgress);
      // Only actually abort once nobody is still waiting on it — a second
      // caller reattaching to this same entry (the reopen-while-downloading
      // case) must not have its download yanked out from under it.
      if (entry.subscribers.size === 0) entry.resumable?.cancelAsync().catch(() => {});
    },
  };
}

// Returns `remoteUrl` immediately (so a never-before-seen item displays
// exactly as fast as it does today) and swaps to the resolved local uri
// once it's ready — either already cached, or freshly downloaded by this
// call. Safe to call for every render; the effect only re-runs when the
// identity actually changes.
export function useCachedUri(category, id, remoteUrl) {
  const [uri, setUri] = useState(remoteUrl);

  useEffect(() => {
    setUri(remoteUrl);
    if (!category || !id || !remoteUrl) return undefined;
    let cancelled = false;
    getCachedUri({ category, id, remoteUrl }).then((cachedUri) => {
      if (!cancelled) setUri(cachedUri);
    });
    return () => {
      cancelled = true;
    };
  }, [category, id, remoteUrl]);

  return uri;
}
