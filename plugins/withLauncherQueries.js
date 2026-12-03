const { withAndroidManifest } = require('@expo/config-plugins');

// react-native-launcher-kit's getSortedApps() (used by the app/daily-limit/
// screen-time pickers) queries PackageManager for ACTION_MAIN/CATEGORY_LAUNCHER
// activities — the exact set of apps a "pick an app to restrict" UI needs.
// Without QUERY_ALL_PACKAGES, Android 11+ package visibility would hide most
// apps from that query unless we declare this <queries> intent filter, so
// this replaces QUERY_ALL_PACKAGES (a broad, heavily-scrutinized permission
// that — combined with an AccessibilityService — is a classic Play Protect
// spyware signature) with the narrow, purpose-matched alternative.
module.exports = function withLauncherQueries(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    manifest.queries = manifest.queries || [];

    const hasLauncherQuery = manifest.queries.some((q) =>
      (q.intent || []).some((intent) =>
        (intent.action || []).some((a) => a.$['android:name'] === 'android.intent.action.MAIN') &&
        (intent.category || []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER')
      )
    );

    if (!hasLauncherQuery) {
      manifest.queries.push({
        intent: [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          },
        ],
      });
    }

    return config;
  });
};
