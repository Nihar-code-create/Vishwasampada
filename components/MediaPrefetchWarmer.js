import { useEffect, useRef } from 'react';
import { fetchGalleryPhotos } from '../lib/gallery';
import { fetchVideos } from '../lib/videos';
import { fetchBooks } from '../lib/books';
import { warmMediaCache } from '../lib/mediaPrefetch';
import { useAuth } from '../contexts/AuthContext';

// Mounted once at the app root, no UI. Once signed in, waits for the
// initial UI to settle, then warms the local media cache (lib/mediaCache.js)
// for gallery photos and video/book covers in the background — so by the
// time the user actually opens those pages (now, or long after the
// 1-hour-signed S3 URLs fetched here have expired), images show instantly
// from disk instead of waiting on a fresh download. Runs once per session.
export default function MediaPrefetchWarmer() {
  const { user } = useAuth();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!user || startedRef.current) return;
    startedRef.current = true;

    // RN's InteractionManager was removed in favor of this — same idea,
    // wait for the UI to settle before doing background work.
    requestIdleCallback(async () => {
      const [{ photos }, { videos }, { books }] = await Promise.all([
        fetchGalleryPhotos(),
        fetchVideos(),
        fetchBooks(),
      ]);

      const items = [
        ...photos.map((photo) => ({ category: 'gallery', id: photo.id, remoteUrl: photo.url })),
        ...videos
          .filter((video) => video.coverUrl)
          .map((video) => ({ category: 'video-covers', id: video.id, remoteUrl: video.coverUrl })),
        ...books
          .filter((book) => book.coverUrl)
          .map((book) => ({ category: 'book-covers', id: book.id, remoteUrl: book.coverUrl })),
      ];

      warmMediaCache(items);
    });
  }, [user]);

  return null;
}
