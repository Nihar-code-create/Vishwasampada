// Selectable profile pictures. Bundled locally in assets/pfp — Metro
// requires each file statically (dynamic require() paths do not bundle),
// so every pfp is listed explicitly here.
export const PFP_IMAGES = {
  1: require('../assets/pfp/pfp 1.png'),
  2: require('../assets/pfp/pfp 2.png'),
  3: require('../assets/pfp/pfp 3.png'),
  4: require('../assets/pfp/pfp 4.png'),
  5: require('../assets/pfp/pfp 5.png'),
  6: require('../assets/pfp/pfp 6.png'),
  7: require('../assets/pfp/pfp 7.png'),
  8: require('../assets/pfp/pfp 8.png'),
  9: require('../assets/pfp/pfp 9.png'),
  10: require('../assets/pfp/pfp 10.png'),
  11: require('../assets/pfp/pfp 11.png'),
  12: require('../assets/pfp/pfp 12.png'),
  13: require('../assets/pfp/pfp 13.png'),
  14: require('../assets/pfp/pfp 14.png'),
  15: require('../assets/pfp/pfp 15.png'),
  16: require('../assets/pfp/pfp 16.png'),
  17: require('../assets/pfp/pfp 17.png'),
  18: require('../assets/pfp/pfp 18.png'),
  19: require('../assets/pfp/pfp 19.png'),
  20: require('../assets/pfp/pfp 20.png'),
  21: require('../assets/pfp/pfp 21.png'),
  22: require('../assets/pfp/pfp 22.png'),
  23: require('../assets/pfp/pfp 23.png'),
  24: require('../assets/pfp/pfp 24.png'),
  25: require('../assets/pfp/pfp 25.png'),
  26: require('../assets/pfp/pfp 26.png'),
  27: require('../assets/pfp/pfp 27.png'),
  28: require('../assets/pfp/pfp 28.png'),
  29: require('../assets/pfp/pfp 29.png'),
  30: require('../assets/pfp/pfp 30.png'),
};

export const PFP_NUMBERS = Object.keys(PFP_IMAGES)
  .map(Number)
  .sort((a, b) => a - b);

export function getPfpImage(pfpNumber) {
  return PFP_IMAGES[pfpNumber] ?? null;
}
