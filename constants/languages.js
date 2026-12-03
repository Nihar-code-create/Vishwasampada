// Every language the app's UI can be switched to. `nativeLabel` is shown in
// the picker itself (in that language's own script) rather than its English
// name, so a user can find their language without already reading English.
export const LANGUAGES = [
  { code: 'en', nativeLabel: 'English', fontKey: 'latin' },
  { code: 'te', nativeLabel: 'తెలుగు', fontKey: 'telugu' },
  { code: 'hi', nativeLabel: 'हिन्दी', fontKey: 'devanagari' },
  { code: 'ta', nativeLabel: 'தமிழ்', fontKey: 'tamil' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', fontKey: 'kannada' },
];

export function getLanguageInfo(code) {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

// Languages offerable for a book or video's own content (as opposed to the
// LANGUAGES list above, which is the app UI's display language).
export const BOOK_LANGUAGES = LANGUAGES.map((l) => l.nativeLabel);
