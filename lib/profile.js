import { getUserProfileApi, patchProfile, postChangePassword, postDeleteAccount, postProfileAvatarPhoto } from './api';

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

export async function updateBirthday(dateOfBirth) {
  try {
    await patchProfile({ dateOfBirth });
    return { error: null };
  } catch (error) {
    console.error('updateBirthday: failed to update profile', error);
    return { error };
  }
}

// Server validates (no spaces, non-empty, case-insensitively unique) and
// returns a 409 with a real message if the username is already taken —
// `error.message` already carries that, so callers don't need to retype it.
export async function updateUsername(username) {
  try {
    await patchProfile({ username });
    return { error: null };
  } catch (error) {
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

// The byline a director has chosen to show on their deployed quotations —
// separate from their account's own fullName/schoolName since they may want
// a different public display name/school. See components/QuoteOfDay.js.
export async function updateDirectorDetails(directorDisplayName, directorSchoolName) {
  try {
    await patchProfile({ directorDisplayName, directorSchoolName });
    return { error: null };
  } catch (error) {
    console.error('updateDirectorDetails: failed to update profile', error);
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

export async function changePassword(currentPassword, newPassword) {
  try {
    await postChangePassword(currentPassword, newPassword);
    return { error: null };
  } catch (error) {
    console.error('changePassword: failed to change password', error);
    return { error: new Error(error.data?.error || error.message) };
  }
}
