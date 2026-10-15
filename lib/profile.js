import { getUserProfileApi, patchProfile, postDeleteAccount, postProfileAvatarPhoto } from './api';

export async function updateAvatar(_userId, pfpNumber) {
  try {
    await patchProfile({ pfpNumber });
    return { error: null };
  } catch (error) {
    console.error('updateAvatar: failed to update profile', error);
    return { error };
  }
}

// `base64`/`mimeType` are an already-cropped-square, already-compressed
// image — see AccountPage's handleUploadPhoto.
export async function updateAvatarPhoto(base64, mimeType) {
  try {
    await postProfileAvatarPhoto({ base64, mimeType });
    return { error: null };
  } catch (error) {
    console.error('updateAvatarPhoto: failed to upload photo', error);
    return { error };
  }
}

export async function updateProfileDetails(
  _userId,
  { fullName, mobileNumber, country, state, city, schoolName, schoolClass, rollNumber }
) {
  try {
    await patchProfile({ fullName, mobileNumber, country, state, city, schoolName, schoolClass, rollNumber });
    return { error: null };
  } catch (error) {
    console.error('updateProfileDetails: failed to update profile', error);
    return { error };
  }
}

export async function updateProfileVisibility(isPublic) {
  try {
    await patchProfile({ isPublic });
    return { error: null };
  } catch (error) {
    console.error('updateProfileVisibility: failed to update profile', error);
    return { error };
  }
}

// Tappable anywhere an Avatar represents another user — see
// UserProfileDialog. Full details come back only if that profile is
// public, the viewer owns it, or the viewer is a mod; otherwise just
// enough to render an Avatar + name (profile.isPublic === false).
export async function fetchUserProfile(id) {
  try {
    const { profile } = await getUserProfileApi(id);
    return { profile, error: null };
  } catch (error) {
    return { profile: null, error };
  }
}

export async function deleteAccount(password) {
  try {
    await postDeleteAccount(password);
    return { error: null };
  } catch (error) {
    console.error('deleteAccount: failed to delete account', error);
    return { error: new Error(error.data?.error || error.message) };
  }
}
