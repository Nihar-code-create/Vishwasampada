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
        //
        // Deduped because this mod is not guaranteed to run against a fresh
        // manifest: `expo prebuild` without --clean re-applies it over the
        // previous output, and a plain append produced
        // tools:replace="android:maxSdkVersion,android:maxSdkVersion",
        // which fails the merger outright with "Multiple entries with same
        // key: android:maxSdkVersion=REPLACE".
        const replacing = new Set(
          (entry.$['tools:replace'] || '').split(',').map((s) => s.trim()).filter(Boolean)
        );
        replacing.add('android:maxSdkVersion');
        entry.$['tools:replace'] = [...replacing].join(',');
      }
    }

    return config;
  });
};
