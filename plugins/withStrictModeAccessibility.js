const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withStringsXml,
} = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_CLASS = 'StrictModeAccessibilityService';
const PACKAGE_CLASS = 'StrictModePackage';
const NATIVE_PACKAGE_SUFFIX = 'strictmode';
const SOURCE_DIR = path.join(__dirname, 'android');
const KOTLIN_FILES = ['StrictModeAccessibilityService.kt', 'StrictModeModule.kt', 'StrictModePackage.kt'];

function javaPackagePath(androidPackage) {
  return androidPackage.split('.').join('/');
}

// android:description on <accessibility-service> must be a @string
// reference — AAPT rejects a literal string there — so the description
// text lives in strings.xml and the XML config just points at it.
function withStrictModeStrings(config) {
  return withStringsXml(config, (config) => {
    config.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: { name: 'strict_mode_accessibility_description' },
          _: "Lets Vishwasampada's Focus Mode detect when a restricted app is opened, so it can send you back to the home screen.",
        },
      ],
      config.modResults
    );
    return config;
  });
}

// Registers the AccessibilityService in AndroidManifest.xml, the same way
// any Accessibility-based app (parental controls, screen readers) must.
function withStrictModeManifest(config) {
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application[0];
    application.service = application.service || [];

    const serviceName = `.${NATIVE_PACKAGE_SUFFIX}.${SERVICE_CLASS}`;
    const alreadyAdded = application.service.some((s) => s.$['android:name'] === serviceName);
    if (!alreadyAdded) {
      application.service.push({
        $: {
          'android:name': serviceName,
          'android:exported': 'true',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:label': 'Vishwasampada Focus Mode',
        },
        'intent-filter': [
          { action: [{ $: { 'android:name': 'android.accessibilityservice.AccessibilityService' } }] },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.accessibilityservice',
              'android:resource': '@xml/strict_mode_accessibility_service',
            },
          },
        ],
      });
    }

    return config;
  });
}

// Copies the Kotlin source + accessibility-service XML config into the
// generated native project — there's no checked-in android/ folder in this
// repo (pure managed Expo/CNG), so these only exist after prebuild/EAS build.
function withStrictModeSources(config) {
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
      const xmlDir = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml');

      fs.mkdirSync(javaDir, { recursive: true });
      fs.mkdirSync(xmlDir, { recursive: true });

      for (const file of KOTLIN_FILES) {
        const source = fs
          .readFileSync(path.join(SOURCE_DIR, file), 'utf8')
          .replace(/__PACKAGE__/g, qualifiedPackage);
        fs.writeFileSync(path.join(javaDir, file), source);
      }

      fs.copyFileSync(
        path.join(SOURCE_DIR, 'strict_mode_accessibility_service.xml'),
        path.join(xmlDir, 'strict_mode_accessibility_service.xml')
      );

      return config;
    },
  ]);
}

// react-native-launcher-kit and other autolinked libraries register
// themselves automatically, but a plain ReactPackage living inside the
// app's own generated project (not a separate npm module) has to be added
// to MainApplication.getPackages() by hand.
function withStrictModePackageRegistration(config) {
  return withMainApplication(config, (config) => {
    const androidPackage = config.android.package;
    const qualifiedClass = `${androidPackage}.${NATIVE_PACKAGE_SUFFIX}.${PACKAGE_CLASS}`;
    const contents = config.modResults.contents;

    if (contents.includes(qualifiedClass)) return config;

    // SDK 54's template: `PackageList(this).packages.apply { ... }` — add()
    // calls go inside that block. Older templates instead assign
    // `val packages = PackageList(this).packages` and `return packages`;
    // both anchors are checked so this survives either template shape.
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

module.exports = function withStrictModeAccessibility(config) {
  config = withStrictModeStrings(config);
  config = withStrictModeManifest(config);
  config = withStrictModeSources(config);
  config = withStrictModePackageRegistration(config);
  return config;
};
