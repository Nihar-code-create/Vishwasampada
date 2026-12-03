// Selectable profile pictures, the same 30 the app bundles (assets/pfp).
// Listed explicitly because a dynamic import path cannot be statically
// analysed and bundled.
const PFP_IMAGES = {
  1: new URL('../assets/pfp/pfp 1.webp', import.meta.url).href,
  2: new URL('../assets/pfp/pfp 2.webp', import.meta.url).href,
  3: new URL('../assets/pfp/pfp 3.webp', import.meta.url).href,
  4: new URL('../assets/pfp/pfp 4.webp', import.meta.url).href,
  5: new URL('../assets/pfp/pfp 5.webp', import.meta.url).href,
  6: new URL('../assets/pfp/pfp 6.webp', import.meta.url).href,
  7: new URL('../assets/pfp/pfp 7.webp', import.meta.url).href,
  8: new URL('../assets/pfp/pfp 8.webp', import.meta.url).href,
  9: new URL('../assets/pfp/pfp 9.webp', import.meta.url).href,
  10: new URL('../assets/pfp/pfp 10.webp', import.meta.url).href,
  11: new URL('../assets/pfp/pfp 11.webp', import.meta.url).href,
  12: new URL('../assets/pfp/pfp 12.webp', import.meta.url).href,
  13: new URL('../assets/pfp/pfp 13.webp', import.meta.url).href,
  14: new URL('../assets/pfp/pfp 14.webp', import.meta.url).href,
  15: new URL('../assets/pfp/pfp 15.webp', import.meta.url).href,
  16: new URL('../assets/pfp/pfp 16.webp', import.meta.url).href,
  17: new URL('../assets/pfp/pfp 17.webp', import.meta.url).href,
  18: new URL('../assets/pfp/pfp 18.webp', import.meta.url).href,
  19: new URL('../assets/pfp/pfp 19.webp', import.meta.url).href,
  20: new URL('../assets/pfp/pfp 20.webp', import.meta.url).href,
  21: new URL('../assets/pfp/pfp 21.webp', import.meta.url).href,
  22: new URL('../assets/pfp/pfp 22.webp', import.meta.url).href,
  23: new URL('../assets/pfp/pfp 23.webp', import.meta.url).href,
  24: new URL('../assets/pfp/pfp 24.webp', import.meta.url).href,
  25: new URL('../assets/pfp/pfp 25.webp', import.meta.url).href,
  26: new URL('../assets/pfp/pfp 26.webp', import.meta.url).href,
  27: new URL('../assets/pfp/pfp 27.webp', import.meta.url).href,
  28: new URL('../assets/pfp/pfp 28.webp', import.meta.url).href,
  29: new URL('../assets/pfp/pfp 29.webp', import.meta.url).href,
  30: new URL('../assets/pfp/pfp 30.webp', import.meta.url).href,
};

export function getPfpImage(pfpNumber) {
  return PFP_IMAGES[Number(pfpNumber)] ?? null;
}
