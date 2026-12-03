import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = 'notifications:settings';

// waterMode: 'alarm' (full-screen swipe-to-stop, today's behavior) or
// 'notification' (plain system notification only, no custom screen/sound).
const DEFAULT_PREFS = {
  allEnabled: true,
  quoteEnabled: true,
  waterMode: 'alarm',
  updatesEnabled: true,
};

export async function getNotificationPrefs() {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_PREFS };
  return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
}

export async function saveNotificationPrefs(prefs) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(prefs));
}
