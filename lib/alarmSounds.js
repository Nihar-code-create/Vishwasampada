import {
  deleteAlarmSoundApi,
  getAlarmSoundsApi,
  postAlarmSound,
  postAlarmSoundPresign,
} from './api';

export async function fetchAlarmSounds() {
  try {
    const { sounds } = await getAlarmSoundsApi();
    return { sounds, error: null };
  } catch (error) {
    return { sounds: [], error };
  }
}

// fetch() has no upload-progress hook, so the PUT itself uses XHR — RN's
// global XMLHttpRequest reports upload.onprogress the same as a browser's.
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

// Presigns and PUTs a local audio file straight to S3, reporting live
// progress (0..1) as it goes. Returns the resulting S3 key.
export async function presignAndUploadAlarmSound(uri, mimeType, onProgress) {
  const { key, uploadUrl } = await postAlarmSoundPresign({ mimeType });
  const fileRes = await fetch(uri);
  const blob = await fileRes.blob();
  await putWithProgress(uploadUrl, blob, mimeType, onProgress);
  return key;
}

export async function createAlarmSound({ label, s3Key }) {
  try {
    const { sound } = await postAlarmSound({ label, s3Key });
    return { sound, error: null };
  } catch (error) {
    return { sound: null, error };
  }
}

export async function deleteAlarmSound(id) {
  try {
    await deleteAlarmSoundApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
