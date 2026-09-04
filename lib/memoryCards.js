import AsyncStorage from '@react-native-async-storage/async-storage';

const SYMBOLS = ['🌸', '🌟', '🔥', '💧', '🌙', '⭐', '🍀', '🎯', '🎨', '🎵'];

export const TOTAL_PAIRS = SYMBOLS.length;
export const TOTAL_CARDS = SYMBOLS.length * 2;
export const GRID_COLUMNS = 4;

const BEST_TIME_KEY = 'memoryCards:bestTimeMs';

export function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export async function loadBestTime() {
  const raw = await AsyncStorage.getItem(BEST_TIME_KEY);
  return raw ? Number(raw) : null;
}

export async function saveBestTime(ms) {
  await AsyncStorage.setItem(BEST_TIME_KEY, String(ms));
}

function shuffle(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateDeck() {
  const pairs = SYMBOLS.flatMap((symbol, index) => [
    { id: `${index}-a`, symbol },
    { id: `${index}-b`, symbol },
  ]);
  return shuffle(pairs);
}
