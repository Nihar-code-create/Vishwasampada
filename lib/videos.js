import {
  deleteVideoApi,
  getVideoCategoriesApi,
  getVideoClipsApi,
  getVideosApi,
  getPublicVideosApi,
  patchVideo,
  postOpenVideo,
  postVideo,
  postVideoPresign,
  postVideoPlayOrder,
  postVideoPlayVerify,
  postRenameVideoCategory,
} from './api';

export async function fetchVideos() {
  try {
    const { videos } = await getVideosApi();
    return { videos, error: null };
  } catch (error) {
    return { videos: [], error };
  }
}

// Same list, reachable with no account — VideosPage uses this for a
// signed-out visitor; actually watching still requires signing in first.
export async function fetchPublicVideos() {
  try {
    const { videos } = await getPublicVideosApi();
    return { videos, error: null };
  } catch (error) {
    return { videos: [], error };
  }
}

// Every category currently in use, used to populate VideosPage's rows and
// the category picker in VideoUploadDialog/VideoEditDialog.
export async function fetchVideoCategories() {
  try {
    const { categories } = await getVideoCategoriesApi();
    return { categories, error: null };
  } catch (error) {
    return { categories: [], error };
  }
}

// Mirrors lib/books.js's renameBookCategory.
export async function renameVideoCategory(from, to) {
  try {
    await postRenameVideoCategory({ from, to });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// fetch() has no upload-progress hook, so the PUT itself uses XHR — same
// approach as lib/books.js's putWithProgress.
function putWithProgress(url, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error('Upload failed. Please try again.'));
    };
    xhr.onerror = () => reject(new Error('Upload failed. Please try again.'));
    xhr.send(blob);
  });
}

// Presigns and PUTs a local file straight to S3 (bypassing Lambda's ~6 MB
// synchronous payload cap, which a video file blows past immediately),
// reporting live progress (0..1). `kind` is 'cover' | 'clip' | 'thumbnail'.
// Returns the resulting S3 key.
export async function presignAndUploadVideoFile(kind, uri, mimeType, onProgress) {
  const { key, uploadUrl } = await postVideoPresign({ kind, mimeType });
  const fileRes = await fetch(uri);
  const blob = await fileRes.blob();
  await putWithProgress(uploadUrl, blob, mimeType, onProgress);
  return key;
}

// Creates the video/course row (plus its clip rows) once every file
// involved is already sitting in S3 via presignAndUploadVideoFile above.
export async function createVideo({ title, description, language, category, isFree, price, kind, coverKey, clips }) {
  try {
    const { video } = await postVideo({ title, description, language, category, isFree, price, kind, coverKey, clips });
    return { video, error: null };
  } catch (error) {
    return { video: null, error };
  }
}

// Google Play Billing equivalents, used by the Android app — same shape
// as lib/books.js's createBookPlayOrder/verifyBookPlayPurchase.
export async function createVideoPlayOrder(id) {
  try {
    const order = await postVideoPlayOrder(id);
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

export async function verifyVideoPlayPurchase(id, payload) {
  try {
    await postVideoPlayVerify(id, payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// Records a watch (free video) or checks purchase access (paid video) and
// returns every clip's short-lived signed URL + thumbnail.
export async function openVideo(id) {
  try {
    const { clips } = await postOpenVideo(id);
    return { clips, error: null };
  } catch (error) {
    return { clips: [], error };
  }
}

// Fetches a video's clip list (title + thumbnail, no video file URL) for
// the edit dialog to show/rename — admin-only, not gated by purchase.
export async function fetchVideoClips(id) {
  try {
    const { clips } = await getVideoClipsApi(id);
    return { clips, error: null };
  } catch (error) {
    return { clips: [], error };
  }
}

// Edits a video/course's metadata, and optionally renames its clips
// (clips: [{id, title}]) — see updateVideo in the Lambda for why the clip
// list's membership itself isn't editable here.
export async function updateVideo(id, { title, description, language, category, isFree, price, coverKey, clips }) {
  try {
    const { video } = await patchVideo(id, { title, description, language, category, isFree, price, coverKey, clips });
    return { video, error: null };
  } catch (error) {
    return { video: null, error };
  }
}

export async function deleteVideo(id) {
  try {
    await deleteVideoApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
