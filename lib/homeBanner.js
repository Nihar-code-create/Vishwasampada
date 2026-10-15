import { deleteHomeBannerApi, getHomeBannerAdminApi, getHomeBannerApi, postHomeBanner } from './api';

export async function fetchHomeBanner() {
  try {
    const { banner } = await getHomeBannerApi();
    return { banner, error: null };
  } catch (error) {
    return { banner: null, error };
  }
}

export async function fetchHomeBannerAdmin() {
  try {
    const { banner } = await getHomeBannerAdminApi();
    return { banner, error: null };
  } catch (error) {
    return { banner: null, error };
  }
}

export async function createHomeBanner({ imageBase64, mimeType, durationMode, days, hours, minutes, startAt }) {
  try {
    const { banner } = await postHomeBanner({ imageBase64, mimeType, durationMode, days, hours, minutes, startAt });
    return { banner, error: null };
  } catch (error) {
    return { banner: null, error };
  }
}

export async function deleteHomeBanner() {
  try {
    await deleteHomeBannerApi();
    return { error: null };
  } catch (error) {
    return { error };
  }
}
