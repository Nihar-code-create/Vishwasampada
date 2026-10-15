import {
  deleteBookApi,
  getBooksApi,
  patchBook,
  postBook,
  postBookOrder,
  postBookPresign,
  postBookVerify,
  postOpenBook,
} from './api';

export async function fetchBooks() {
  try {
    const { books } = await getBooksApi();
    return { books, error: null };
  } catch (error) {
    return { books: [], error };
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

// Presigns and PUTs a local file straight to S3 (bypassing Lambda, which
// caps synchronous payloads at ~6 MB — far under what a book PDF can be),
// reporting live progress (0..1) as it goes. Returns the resulting S3 key.
export async function presignAndUploadFile(kind, uri, mimeType, onProgress) {
  const { key, uploadUrl } = await postBookPresign({ kind, mimeType });
  const fileRes = await fetch(uri);
  const blob = await fileRes.blob();
  await putWithProgress(uploadUrl, blob, mimeType, onProgress);
  return key;
}

// Creates the book row once both files are already sitting in S3 (the
// dialog uploads each one to S3 as soon as it's picked, via
// presignAndUploadFile above, rather than waiting for this final step).
export async function createBook({ title, description, language, isFree, price, s3Key, coverKey }) {
  try {
    const { book } = await postBook({ title, description, language, isFree, price, s3Key, coverKey });
    return { book, error: null };
  } catch (error) {
    return { book: null, error };
  }
}

// Starts a Razorpay checkout for a priced book — creates a server-side
// order the client then hands to RazorpayCheckout.open().
export async function createBookOrder(id) {
  try {
    const order = await postBookOrder(id);
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

// Reports what Razorpay's checkout returned so the server can verify the
// signature and (only if it's genuine) record the purchase.
export async function verifyBookPurchase(id, payload) {
  try {
    await postBookVerify(id, payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// Records a read (free book) or checks purchase access (paid book) and
// returns a short-lived signed URL to the PDF.
export async function openBook(id) {
  try {
    const { url } = await postOpenBook(id);
    return { url, error: null };
  } catch (error) {
    return { url: null, error };
  }
}

// Edits a book's metadata — see updateBook in the Lambda for why the PDF
// itself isn't editable here.
export async function updateBook(id, { title, description, language, isFree, price, coverKey }) {
  try {
    const { book } = await patchBook(id, { title, description, language, isFree, price, coverKey });
    return { book, error: null };
  } catch (error) {
    return { book: null, error };
  }
}

export async function deleteBook(id) {
  try {
    await deleteBookApi(id);
    return { error: null };
  } catch (error) {
    return { error };
  }
}
