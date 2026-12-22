import {
  deleteGalleryPhotoApi,
  getGalleryPhotosApi,
  getPublicGalleryPhotosApi,
  postGalleryPhoto,
  postGalleryPhotosReorder,
} from './api';

export async function fetchGalleryPhotos() {
  try {
    const { photos } = await getGalleryPhotosApi();
    return { photos, error: null };
  } catch (error) {
    return { photos: [], error };
  }
}

// Same list, reachable with no account — GalleryPage uses this for a
// signed-out visitor.
export async function fetchPublicGalleryPhotos() {
  try {
    const { photos } = await getPublicGalleryPhotosApi();
    return { photos, error: null };
  } catch (error) {
    return { photos: [], error };
  }
}

export async function uploadGalleryPhoto(imageBase64, mimeType) {
  try {
    const { photo } = await postGalleryPhoto({ imageBase64, mimeType });
    return { photo, error: null };
  } catch (error) {
    return { photo: null, error };
  }
}

export async function deleteGalleryPhoto(id) {
  try {
    await deleteGalleryPhotoApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function reorderGalleryPhotos(orderedIds) {
  try {
    await postGalleryPhotosReorder({ orderedIds });
    return { error: null };
  } catch (error) {
    return { error };
  }
}
