import WORDS_BY_LENGTH from './wordScrambleWords.json';

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 20;
export const QUESTIONS_PER_ROUND = 10;
export const SECONDS_PER_WORD = 20;

function shuffle(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Levels 1-20 climb through word length in three-level steps, so a round
// only gets meaningfully harder every few levels instead of every one.
export function targetLength(level) {
  const clamped = Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, level));
  if (clamped <= 3) return 3;
  if (clamped <= 6) return 4;
  if (clamped <= 9) return 5;
  if (clamped <= 12) return 6;
  if (clamped <= 15) return 7;
  if (clamped <= 18) return 8;
  return 9;
}

function multiset(str) {
  return str.toUpperCase().split('').sort().join('');
}

// Groups every word of a given length by its sorted letters, so any two (or
// more) words in the bank that happen to be true anagrams of each other are
// discovered automatically from the data — no hand-curated pair list needed.
const ANAGRAM_INDEX_BY_LENGTH = {};
function anagramIndexFor(length) {
  if (ANAGRAM_INDEX_BY_LENGTH[length]) return ANAGRAM_INDEX_BY_LENGTH[length];

  const index = new Map();
  for (const word of WORDS_BY_LENGTH[length] || []) {
    const key = multiset(word);
    const upper = word.toUpperCase();
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(upper);
  }
  ANAGRAM_INDEX_BY_LENGTH[length] = index;
  return index;
}

function acceptedAnswersFor(word) {
  const index = anagramIndexFor(word.length);
  return index.get(multiset(word)) || [word.toUpperCase()];
}

function scrambleWord(word) {
  const letters = word.toUpperCase().split('');
  if (letters.length <= 1) return letters;
  let attempt = letters;
  let guard = 0;
  do {
    attempt = shuffle(letters);
    guard += 1;
  } while (attempt.join('') === letters.join('') && guard < 20);
  return attempt;
}

export function generateRound(level) {
  const length = targetLength(level);
  const pool = shuffle(WORDS_BY_LENGTH[length]);
  const words = pool.slice(0, QUESTIONS_PER_ROUND);

  return words.map((word) => ({
    word: word.toUpperCase(),
    letters: scrambleWord(word),
    accepted: acceptedAnswersFor(word),
  }));
}
