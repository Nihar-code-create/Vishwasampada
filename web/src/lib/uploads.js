// Shared by the mod upload forms on Books/Videos/Gallery — presigns a
// local file straight to S3 (bypassing Lambda's payload cap, same reasoning
// as presignAndUploadFile in the root app's lib/books.js) and returns the
// resulting key to hand to the matching create endpoint.
export async function presignAndUpload(presignFn, kind, file) {
  const { key, uploadUrl } = await presignFn({ kind, mimeType: file.type });
  const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  if (!res.ok) throw new Error('Upload failed. Please try again.');
  return key;
}

// Gallery photos go straight through Lambda as base64 (see
// uploadGalleryPhoto in the lambda) rather than a presigned S3 PUT — small
// enough to not need the presign dance books/videos use.
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}
