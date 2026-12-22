import {
  deleteBookApi,
  getBookCategoriesApi,
  getBooksApi,
  getPublicBooksApi,
  patchBook,
  postBook,
  postBookPlayOrder,
  postBookPlayVerify,
  postBookDownloadPlayOrder,
  postBookDownloadPlayVerify,
  postBookPresign,
  postBooksReorder,
  postDownloadBook,
  postOpenBook,
  postRenameBookCategory,
} from './api';

export async function fetchBooks() {
  try {
    const { books } = await getBooksApi();
    return { books, error: null };
  } catch (error) {
    return { books: [], error };
  }
}

// Same list, reachable with no account — covers/titles/prices only, no
// per-user hasAccess/hasDownloadAccess/gift fields. Used by BooksPage for
// a signed-out visitor; actually reading/downloading/buying still goes
// through the authenticated routes above and is asked to sign in first.
export async function fetchPublicBooks() {
  try {
    const { books } = await getPublicBooksApi();
    return { books, error: null };
  } catch (error) {
    return { books: [], error };
  }
}

// Every category currently in use, used to populate BooksPage's rows and
// the category picker in BookUploadDialog/BookEditDialog.
export async function fetchBookCategories() {
  try {
    const { categories } = await getBookCategoriesApi();
    return { categories, error: null };
  } catch (error) {
    return { categories: [], error };
  }
}

// Renames (or, if `to` already exists, merges into) a category across
// every book that used it.
export async function renameBookCategory(from, to) {
  try {
    await postRenameBookCategory({ from, to });
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// Mod drags books into a new order in the Read E Books grid — mirrors
// lib/gallery.js's reorderGalleryPhotos exactly.
export async function reorderBooks(orderedIds) {
  try {
    await postBooksReorder({ orderedIds });
    return { error: null };
  } catch (error) {
    return { error };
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
export async function createBook({ title, description, language, category, isFree, price, downloadPrice, s3Key, coverKey }) {
  try {
    const { book } = await postBook({ title, description, language, category, isFree, price, downloadPrice, s3Key, coverKey });
    return { book, error: null };
  } catch (error) {
    return { book: null, error };
  }
}

// Google Play Billing equivalents of the two above, used by the Android
// app — Play requires its own billing system for digital content bought
// in-app. The server publishes the book's price to Play and answers with
// the product to charge against; nothing here decides what anything costs.
export async function createBookPlayOrder(id) {
  try {
    const order = await postBookPlayOrder(id);
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

// Hands Play's purchase token to the server, which re-reads the purchase
// from Google before granting anything — the client's claim that it paid
// carries no more weight here than it did with Razorpay's signature.
export async function verifyBookPlayPurchase(id, payload) {
  try {
    await postBookPlayVerify(id, payload);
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

// Play Billing equivalents for the download price, which is its own
// product on Play ('bookdl_' rather than 'book_') exactly as it's its own
// price here.
export async function createBookDownloadPlayOrder(id) {
  try {
    const order = await postBookDownloadPlayOrder(id);
    return { order, error: null };
  } catch (error) {
    return { order: null, error };
  }
}

export async function verifyBookDownloadPlayPurchase(id, payload) {
  try {
    await postBookDownloadPlayVerify(id, payload);
    return { error: null };
  } catch (error) {
    return { error };
  }
}

// Checks the caller already paid to download this book and returns a
// short-lived signed URL to the raw PDF, meant to be opened directly so
// the OS downloads it (unlike openBook's URL, which only ever feeds the
// in-app viewer).
export async function downloadBook(id) {
  try {
    const { url } = await postDownloadBook(id);
    return { url, error: null };
  } catch (error) {
    return { url: null, error };
  }
}

// Edits a book's metadata — see updateBook in the Lambda for why the PDF
// itself isn't editable here.
export async function updateBook(id, { title, description, language, category, isFree, price, downloadPrice, coverKey }) {
  try {
    const { book } = await patchBook(id, { title, description, language, category, isFree, price, downloadPrice, coverKey });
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
