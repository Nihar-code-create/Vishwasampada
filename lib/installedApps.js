import { Platform } from 'react-native';

// Listing apps actually installed on the device has no JS-only API — it
// needs native code. react-native-launcher-kit provides that on Android,
// but only inside a custom development build; it is unavailable in Expo
// Go. iOS has no equivalent at all (Apple does not let third-party apps
// enumerate installed apps), so this always errors there.
export async function getInstalledApps() {
  if (Platform.OS !== 'android') {
    return {
      data: [],
      error: new Error('Picking apps from your device is only available on Android.'),
    };
  }

  try {
    const { InstalledApps } = require('react-native-launcher-kit');
    const apps = await InstalledApps.getSortedApps({ includeVersion: false, includeAccentColor: false });
    return { data: apps, error: null };
  } catch (error) {
    console.error('getInstalledApps: failed to load installed apps', error);
    return {
      data: [],
      error: new Error('Could not read installed apps. This needs a custom development build, not Expo Go.'),
    };
  }
}
