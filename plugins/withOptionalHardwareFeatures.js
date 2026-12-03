const { withAndroidManifest } = require('@expo/config-plugins');

// Play Console's pre-launch report flags android.hardware.screen.portrait
// and android.hardware.wifi as *required* features, which silently shrinks
// the store listing to only devices with wifi radios that can lock to
// portrait. Neither is actually essential: screen.portrait gets inferred by
// AAPT purely from MainActivity's fixed android:screenOrientation="portrait"
// (set via app.json's top-level "orientation"), and wifi gets pulled in as
// required by some dependency's own merged-in manifest — the app only needs
// *some* network connection, cellular data works fine. Declaring both here
// as required="false" (with tools:replace so this wins over whatever a
// dependency's manifest says) keeps the portrait lock while no longer
// excluding wifi-less or orientation-flexible devices from installing.
const OPTIONAL_FEATURES = ['android.hardware.wifi', 'android.hardware.screen.portrait'];

module.exports = function withOptionalHardwareFeatures(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest['uses-feature'] = manifest['uses-feature'] || [];

    for (const name of OPTIONAL_FEATURES) {
      const existing = manifest['uses-feature'].find((f) => f.$?.['android:name'] === name);
      if (existing) {
        existing.$['android:required'] = 'false';
        existing.$['tools:replace'] = 'android:required';
      } else {
        manifest['uses-feature'].push({
          $: { 'android:name': name, 'android:required': 'false', 'tools:replace': 'android:required' },
        });
      }
    }

    return config;
  });
};
