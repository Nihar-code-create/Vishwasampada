// POST /profile/avatar-photo takes raw base64 in a JSON body and stores
// it as-is (see uploadProfilePhoto in aws/lambda/index.mjs) — the server
// does no resizing, and the app's native client crops and compresses
// before it calls the same endpoint. So the browser has to do that work
// too: a straight phone photo would be several MB, and base64 inflates
// it by a third again, which runs into the Lambda request size limit.
// Centre-cropped to a square and re-encoded at 512px, a photo lands at
// roughly 50-150 KB.
const MAX_SIDE = 512;
const QUALITY = 0.82;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

export async function squareAvatarFromFile(file) {
  if (!file.type.startsWith('image/')) throw new Error('That file is not an image.');
  if (file.size > MAX_FILE_BYTES) throw new Error('That image is too large — pick one under 15 MB.');

  const { source, release } = await decode(file);
  try {
    const w = source.naturalWidth || source.width;
    const h = source.naturalHeight || source.height;
    if (!w || !h) throw new Error("That image couldn't be read.");

    const side = Math.min(w, h);
    const out = Math.min(MAX_SIDE, side);
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, out, out);

    const dataUrl = canvas.toDataURL('image/jpeg', QUALITY);
    return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(',') + 1), mimeType: 'image/jpeg' };
  } finally {
    release();
  }
}

// createImageBitmap is the cheap path and applies the EXIF rotation that
// phone cameras rely on; the <img> fallback covers browsers that reject
// the options bag.
async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, release: () => bitmap.close?.() };
    } catch {
      /* fall through */
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("That image couldn't be read.");
  }
  return { source: img, release: () => URL.revokeObjectURL(url) };
}
