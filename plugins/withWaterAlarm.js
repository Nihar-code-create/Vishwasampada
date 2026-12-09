const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGE_CLASS = 'WaterAlarmPackage';
const NATIVE_PACKAGE_SUFFIX = 'wateralarm';
const SOURCE_DIR = path.join(__dirname, 'android');
const KOTLIN_FILES = [
  'WaterAlarmStore.kt',
  'WaterAlarmNotifier.kt',
  'WaterAlarmReceiver.kt',
  'WaterAlarmBootReceiver.kt',
  'WaterAlarmService.kt',
  'WaterAlarmModule.kt',
  'WaterAlarmPackage.kt',
];
// Every file's basename doubles as its Android raw-resource name (and as
// the matching id in constants/alarmSounds.js) — kept in sync by hand
// since both sides are short, plain lists.
const SOUNDS_DIR = path.join(__dirname, '..', 'assets', 'Sounds');

const PERMISSIONS = [
  'android.permission.WAKE_LOCK',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
];

function javaPackagePath(androidPackage) {
  return androidPackage.split('.').join('/');
}

function withWaterAlarmPermissions(config) {
  return AndroidConfig.Permissions.withPermissions(config, PERMISSIONS);
}

// Registers the foreground Service + two BroadcastReceivers that let the
// alarm fire, ring, and reschedule itself entirely independently of the JS
// engine — the same reasoning as StrictModeAccessibilityService running
// without React Native alive.
function withWaterAlarmManifest(config) {
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application[0];
    application.service = application.service || [];
    application.receiver = application.receiver || [];

    const serviceName = `.${NATIVE_PACKAGE_SUFFIX}.WaterAlarmService`;
    if (!application.service.some((s) => s.$['android:name'] === serviceName)) {
      application.service.push({
        $: {
          'android:name': serviceName,
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaPlayback',
        },
      });
    }

    const receiverName = `.${NATIVE_PACKAGE_SUFFIX}.WaterAlarmReceiver`;
    if (!application.receiver.some((r) => r.$['android:name'] === receiverName)) {
      application.receiver.push({
        $: { 'android:name': receiverName, 'android:exported': 'false' },
      });
    }

    const bootReceiverName = `.${NATIVE_PACKAGE_SUFFIX}.WaterAlarmBootReceiver`;
    if (!application.receiver.some((r) => r.$['android:name'] === bootReceiverName)) {
      application.receiver.push({
        $: { 'android:name': bootReceiverName, 'android:exported': 'false' },
        'intent-filter': [
          { action: [{ $: { 'android:name': 'android.intent.action.BOOT_COMPLETED' } }] },
        ],
      });
    }

    return config;
  });
}

function withWaterAlarmSources(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const androidPackage = config.android.package;
      const qualifiedPackage = `${androidPackage}.${NATIVE_PACKAGE_SUFFIX}`;
      const javaDir = path.join(
        config.modRequest.platformProjectRoot,
        'app/src/main/java',
        javaPackagePath(androidPackage),
        NATIVE_PACKAGE_SUFFIX
      );
      fs.mkdirSync(javaDir, { recursive: true });

      for (const file of KOTLIN_FILES) {
        const source = fs
          .readFileSync(path.join(SOURCE_DIR, file), 'utf8')
          .replace(/__PACKAGE__/g, qualifiedPackage);
        fs.writeFileSync(path.join(javaDir, file), source);
      }

      return config;
    },
  ]);
}

// Copies the app's bundled alarm-sound mp3s into res/raw/ as real Android
// resources, so WaterAlarmService (native, no JS/Metro bundle involved) can
// actually play whichever one the user picked — a resource id is the only
// way native code can reference a packaged audio file. Android resource
// names must be lowercase a-z0-9_ with no leading digit, which is exactly
// why these files were already named that way (see constants/alarmSounds.js).
function withWaterAlarmSounds(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      const rawDir = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/raw');
      fs.mkdirSync(rawDir, { recursive: true });
      for (const file of fs.readdirSync(SOUNDS_DIR)) {
        if (!file.endsWith('.mp3')) continue;
        fs.copyFileSync(path.join(SOUNDS_DIR, file), path.join(rawDir, file));
      }
      return config;
    },
  ]);
}

function withWaterAlarmPackageRegistration(config) {
  return withMainApplication(config, (config) => {
    const androidPackage = config.android.package;
    const qualifiedClass = `${androidPackage}.${NATIVE_PACKAGE_SUFFIX}.${PACKAGE_CLASS}`;
    const contents = config.modResults.contents;

    if (contents.includes(qualifiedClass)) return config;

    const applyAnchor = 'PackageList(this).packages.apply {';
    const valAnchor = 'val packages = PackageList(this).packages';

    if (contents.includes(applyAnchor)) {
      config.modResults.contents = contents.replace(
        applyAnchor,
        `${applyAnchor}\n              add(${qualifiedClass}())`
      );
    } else if (contents.includes(valAnchor)) {
      config.modResults.contents = contents.replace(
        valAnchor,
        `${valAnchor}\n            packages.add(${qualifiedClass}())`
      );
    }

    return config;
  });
}

module.exports = function withWaterAlarm(config) {
  config = withWaterAlarmPermissions(config);
  config = withWaterAlarmManifest(config);
  config = withWaterAlarmSources(config);
  config = withWaterAlarmSounds(config);
  config = withWaterAlarmPackageRegistration(config);
  return config;
};
