const { withAndroidManifest } = require('@expo/config-plugins');

// expo-image-picker declares READ_EXTERNAL_STORAGE and
// WRITE_EXTERNAL_STORAGE unbounded, but it only ever *requests* them below
// Android 13 — from API 33 up, getMediaLibraryPermissions() returns an
// empty array because picking goes through the system photo picker, which
// needs no permission at all.
//
// Left unbounded, Play sees the app asking for broad storage access on
// modern Android and treats it as a scoped-storage/permissions problem,
// even though nothing ever requests it there. Capping both at
// maxSdkVersion 32 declares them exactly where they're genuinely used and
// drops them everywhere else. Blocking them outright instead would break
// avatar/cover/ID-card picking for everyone still on Android 7-12.
const LEGACY_STORAGE_PERMISSIONS = {
  'android.permission.READ_EXTERNAL_STORAGE': '32',
  'android.permission.WRITE_EXTERNAL_STORAGE': '32',
};

module.exports = function withScopedLegacyStorage(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];

    for (const [name, maxSdkVersion] of Object.entries(LEGACY_STORAGE_PERMISSIONS)) {
      const entries = manifest['uses-permission'].filter((p) => p.$?.['android:name'] === name);
      if (entries.length === 0) continue;
      for (const entry of entries) {
        entry.$['android:maxSdkVersion'] = maxSdkVersion;
        // A dependency's own manifest declares these without a cap, and the
        // merger keeps the widest value unless told which one wins.
        entry.$['tools:replace'] = entry.$['tools:replace']
          ? `${entry.$['tools:replace']},android:maxSdkVersion`
          : 'android:maxSdkVersion';
      }
    }

    return config;
  });
};
