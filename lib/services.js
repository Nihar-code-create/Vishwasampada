import {
  deleteServiceApi,
  deleteServiceRegister,
  getServiceRegistrationsApi,
  getServicesApi,
  getPublicServicesApi,
  patchService,
  postService,
  postServicePresign,
  postServiceRegister,
  postServicesReorder,
} from './api';

export async function fetchServices() {
  try {
    const { services } = await getServicesApi();
    return { services, error: null };
  } catch (error) {
    return { services: [], error };
  }
}

// Same list, reachable with no account — ServicesPage uses this for a
// signed-out visitor; actually requesting/registering still requires
// signing in first.
export async function fetchPublicServices() {
  try {
    const { services } = await getPublicServicesApi();
    return { services, error: null };
  } catch (error) {
    return { services: [], error };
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

// Presigns and PUTs a local cover image straight to S3, reporting live
// progress (0..1) as it goes. Returns the resulting S3 key.
export async function presignAndUploadServiceCover(uri, mimeType, onProgress) {
  const { key, uploadUrl } = await postServicePresign({ mimeType });
  const fileRes = await fetch(uri);
  const blob = await fileRes.blob();
  await putWithProgress(uploadUrl, blob, mimeType, onProgress);
  return key;
}

export async function createService({ title, description, serviceType, buttonType, actionUrl, coverKey }) {
  try {
    const { service } = await postService({ title, description, serviceType, buttonType, actionUrl, coverKey });
    return { service, error: null };
  } catch (error) {
    return { service: null, error };
  }
}

// Records a tap of the "Request Service" button — only ever called for a
// button_type 'request' service; 'register'/'join_group' just open their
// actionUrl client-side (see ServiceDetailDialog) and never reach here.
export async function registerForService(id) {
  try {
    await postServiceRegister(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// Aborts an earlier request — tapping "Requested" again.
export async function cancelServiceRequest(id) {
  try {
    await deleteServiceRegister(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function updateService(id, { title, description, serviceType, buttonType, actionUrl, coverKey }) {
  try {
    const { service } = await patchService(id, { title, description, serviceType, buttonType, actionUrl, coverKey });
    return { service, error: null };
  } catch (error) {
    return { service: null, error };
  }
}

export async function deleteService(id) {
  try {
    await deleteServiceApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// orderedIds is every service currently in serviceType, top to bottom.
export async function reorderServices(serviceType, orderedIds) {
  try {
    await postServicesReorder({ serviceType, orderedIds });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

export async function fetchServiceRegistrations(id) {
  try {
    const { registrations } = await getServiceRegistrationsApi(id);
    return { registrations, error: null };
  } catch (error) {
    return { registrations: [], error };
  }
}
