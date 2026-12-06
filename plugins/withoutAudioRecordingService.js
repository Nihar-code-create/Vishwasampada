const { withAndroidManifest } = require('@expo/config-plugins');

// expo-audio's own manifest always contributes two foreground services:
// AudioControlsService (mediaPlayback) and AudioRecordingService, declared
// with android:foregroundServiceType="microphone". The app never records
// audio — RECORD_AUDIO is in app.json's blockedPermissions — so the
// recording service can never legally start, and its FGS type is dead
// weight in the merged manifest.
//
// Dead weight with a cost, though: Play reads foreground service types off
// the manifest, and a "microphone" service in an app with no recording
// feature is exactly the mismatch that turns an otherwise routine review
// into a "tell us why you need this" round trip. Removing the <service>
// outright (tools:node="remove", which wins over the library's own entry
// during manifest merging) means the declared set matches what the app
// actually does: one mediaPlayback service, for the water alarm.
const REMOVED_SERVICES = ['expo.modules.audio.service.AudioRecordingService'];

module.exports = function withoutAudioRecordingService(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const application = manifest.application?.[0];
    if (!application) return config;

    // The merger only honours tools:* attributes when the namespace is
    // declared on <manifest>; prebuild adds it for blockedPermissions, but
    // this plugin must not depend on that having happened first.
    manifest.$ = manifest.$ || {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    application.service = application.service || [];

    for (const name of REMOVED_SERVICES) {
      const existing = application.service.find((s) => s.$?.['android:name'] === name);
      if (existing) {
        existing.$['tools:node'] = 'remove';
      } else {
        // The library's service is merged in later, so in the usual case
        // there is nothing here yet to annotate — the removal marker has
        // to be added as its own entry for the merger to act on.
        application.service.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
      }
    }

    return config;
  });
};
