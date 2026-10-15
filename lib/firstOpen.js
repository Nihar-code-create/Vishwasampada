import AsyncStorage from '@react-native-async-storage/async-storage';

const FIRST_OPEN_KEY = 'app:firstOpenedDate';

function todayLocalISODate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Records the first calendar day the app was ever opened on this device
// (cleared again on reinstall, since AsyncStorage doesn't survive one).
// Screen Time uses this to hold off showing usage numbers until the next
// day, so a partial first day never shows a misleadingly small total.
export async function ensureFirstOpenRecorded() {
  const existing = await AsyncStorage.getItem(FIRST_OPEN_KEY);
  if (!existing) {
    await AsyncStorage.setItem(FIRST_OPEN_KEY, todayLocalISODate());
  }
}

export async function isScreenTimeAvailable() {
  const firstOpenedDate = await AsyncStorage.getItem(FIRST_OPEN_KEY);
  if (!firstOpenedDate) return false;
  return todayLocalISODate() !== firstOpenedDate;
}
