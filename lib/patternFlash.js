import AsyncStorage from '@react-native-async-storage/async-storage';

export const TILE_COUNT = 4;
export const MIN_SPEED = 1;
export const MAX_SPEED = 3;
export const ROUND_WIN_THRESHOLD = 5;

const BEST_ROUND_KEY = 'patternFlash:bestRound';

// How long each tile stays lit (and the gap before the next one) during
// computer playback. Lower speed = slower, easier to follow for young kids.
const STEP_DURATION_MS = { 1: 700, 2: 550, 3: 400 };

export function stepDurationMs(speed) {
  return STEP_DURATION_MS[speed] ?? STEP_DURATION_MS[MIN_SPEED];
}

export function nextStep() {
  return Math.floor(Math.random() * TILE_COUNT);
}

export async function loadBestRound() {
  const raw = await AsyncStorage.getItem(BEST_ROUND_KEY);
  return raw ? Number(raw) : null;
}

export async function saveBestRound(round) {
  await AsyncStorage.setItem(BEST_ROUND_KEY, String(round));
}
