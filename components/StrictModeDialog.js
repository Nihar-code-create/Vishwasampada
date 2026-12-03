import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import DailyLimitPicker from './DailyLimitPicker';
import AppPickerDialog from './AppPickerDialog';
import AccessibilityDisclosure from './AccessibilityDisclosure';
import PinForm from './PinForm';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { getInstalledApps } from '../lib/installedApps';
import { isAccessibilityServiceEnabled, openAccessibilitySettings, syncBlockedApps } from '../lib/strictModeNative';
import {
  getStrictModeApps,
  addStrictModeApp,
  updateStrictModeAppLimit,
  restrictStrictModeApp,
  removeStrictModeApp,
  setStrictModeEnabled,
  hasStrictModePin,
  setStrictModePin,
} from '../lib/strictMode';

const DEFAULT_LIMIT_MINUTES = 60;

// Every sub-screen below (app picker, PIN creation) renders as content
// inside this single Modal instead of opening a Modal of its own — Android
// does not reliably deliver touches to a second native Modal stacked on top
// of a first one, which made "Add Apps" and the daily-limit picker
// unresponsive in a standalone build even though they rendered fine.
export default function StrictModeDialog({ visible, onClose }) {
  const { user, profile, refreshProfile } = useAuth();
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState('main'); // 'main' | 'picker' | 'pinCreate' | 'disclosure'
  const [expandedAppId, setExpandedAppId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [iconByPackage, setIconByPackage] = useState({});
  const [brokenIcons, setBrokenIcons] = useState({});
  const [accessibilityGranted, setAccessibilityGranted] = useState(true);

  const enabled = !!profile?.strict_mode_enabled;

  useEffect(() => {
    if (!visible || !user?.id) return;
    let cancelled = false;
    setLoading(true);
    getStrictModeApps(user.id).then(({ data }) => {
      if (!cancelled) {
        setApps(data);
        syncBlockedApps(enabled, data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, user?.id]);

  // The Accessibility permission (needed for actual on-device enforcement)
  // can only be granted from Settings, not from inside the app — re-check
  // whenever the dialog opens and whenever the app comes back to the
  // foreground, since that's when the user would be returning from there.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const check = () => {
      isAccessibilityServiceEnabled().then((granted) => {
        if (!cancelled) setAccessibilityGranted(granted);
      });
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [visible]);

  // Added apps are only persisted as packageName/label/limit — the icon
  // itself isn't stored server-side, so it's looked up again from the
  // device's installed apps (already fetched for the picker) and matched
  // by package name purely for display here.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    getInstalledApps().then(({ data }) => {
      if (cancelled || !data) return;
      const map = {};
      data.forEach((app) => {
        map[app.packageName] = app.icon;
      });
      setIconByPackage(map);
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      setView('main');
      setExpandedAppId(null);
      setError('');
    }
  }, [visible]);

  if (!visible) return null;

  const handlePick = async (pickedApp) => {
    const { data, error: addError } = await addStrictModeApp(user.id, {
      packageName: pickedApp.packageName,
      appLabel: pickedApp.label,
      dailyLimitMinutes: DEFAULT_LIMIT_MINUTES,
    });
    if (addError) {
      // Surfaces the real reason (network/auth/server message) instead of a
      // generic string — a generic "try again" here was indistinguishable
      // whether the cause was no connection, a stale session, or a real
      // server error, which made this impossible to diagnose from a report
      // alone (see addStrictModeApp in lib/strictMode.js, which already
      // logs the same error to the console on-device).
      setError(addError.message ? `Could not add that app: ${addError.message}` : 'Could not add that app. Try again.');
      return;
    }
    const nextApps = [...apps, data];
    setApps(nextApps);
    syncBlockedApps(enabled, nextApps);
    setView('main');
  };

  const handleLimitChange = async (appId, minutes) => {
    const nextApps = apps.map((app) =>
      app.id === appId ? { ...app, daily_limit_minutes: minutes, restricted: false } : app
    );
    setApps(nextApps);
    setExpandedAppId(null);
    syncBlockedApps(enabled, nextApps);
    await updateStrictModeAppLimit(appId, minutes);
  };

  const handleRestrict = async (appId) => {
    const nextApps = apps.map((app) => (app.id === appId ? { ...app, restricted: true } : app));
    setApps(nextApps);
    setExpandedAppId(null);
    syncBlockedApps(enabled, nextApps);
    await restrictStrictModeApp(appId);
  };

  const handleRemove = async (appId) => {
    const nextApps = apps.filter((app) => app.id !== appId);
    setApps(nextApps);
    syncBlockedApps(enabled, nextApps);
    await removeStrictModeApp(appId);
  };

  const handleTurnOff = async () => {
    setSaving(true);
    setError('');
    const { error: disableError } = await setStrictModeEnabled(user.id, false);
    setSaving(false);
    if (disableError) {
      setError('Could not turn off Focus Mode. Try again.');
      return;
    }
    await refreshProfile();
  };

  const handleSetStrictMode = async () => {
    if (apps.length === 0) {
      setError('Add at least one app first.');
      return;
    }
    // The disclosure has to come before the Accessibility grant, not after
    // Focus Mode is already on — so turning it on without the grant routes
    // through it rather than enabling a mode that silently can't enforce
    // anything until the user happens to notice the banner.
    if (!accessibilityGranted) {
      setError('');
      setView('disclosure');
      return;
    }
    setError('');
    setSaving(true);
    const { hasPin } = await hasStrictModePin(user.id);
    setSaving(false);

    if (!hasPin) {
      setView('pinCreate');
      return;
    }

    setSaving(true);
    const { error: enableError } = await setStrictModeEnabled(user.id, true);
    setSaving(false);
    if (enableError) {
      setError('Could not turn on Focus Mode. Try again.');
      return;
    }
    await refreshProfile();
  };

  const handleCreatePin = async (pin) => {
    const { error: pinError } = await setStrictModePin(user.id, pin);
    if (pinError) return { error: new Error('Could not save your PIN. Try again.') };

    const { error: enableError } = await setStrictModeEnabled(user.id, true);
    if (enableError) return { error: new Error('Could not turn on Focus Mode. Try again.') };

    await refreshProfile();
    setView('main');
    return { error: null };
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.centerWrap} pointerEvents="box-none">
          <GlassSurface
            radius={24}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            {view === 'disclosure' ? (
              <AccessibilityDisclosure
                onCancel={() => setView('main')}
                onAccept={() => {
                  setView('main');
                  openAccessibilitySettings();
                }}
              />
            ) : view === 'picker' ? (
              <AppPickerDialog
                excludePackages={apps.map((app) => app.package_name)}
                onPick={handlePick}
                onBack={() => setView('main')}
              />
            ) : view === 'pinCreate' ? (
              <>
                <View style={styles.header}>
                  <Pressable onPress={() => setView('main')} hitSlop={10} style={styles.backButton}>
                    <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
                    <Text style={styles.backText}>Back</Text>
                  </Pressable>
                  <Text style={styles.title}>Create a Focus Mode PIN</Text>
                  <View style={styles.backButton} />
                </View>
                <PinForm
                  mode="create"
                  subtitle="You'll need this 6-digit PIN to reopen or turn off Focus Mode."
                  onSubmit={handleCreatePin}
                />
              </>
            ) : (
              <>
                <View style={styles.header}>
                  <View style={styles.headerTitleRow}>
                    <Text style={styles.title}>Focus Mode</Text>
                    {enabled && (
                      <View style={styles.statusPill}>
                        <View style={styles.statusDot} />
                        <Text style={styles.statusText}>ON</Text>
                      </View>
                    )}
                  </View>
                  <Pressable onPress={onClose} hitSlop={10}>
                    <Ionicons name="close" size={20} color={COLORS.textPrimary} />
                  </Pressable>
                </View>

                {!accessibilityGranted && (
                  <Pressable style={styles.accessibilityBanner} onPress={() => setView('disclosure')}>
                    <Ionicons name="warning-outline" size={16} color="#b45309" />
                    <Text style={styles.accessibilityBannerText}>
                      Focus Mode needs Accessibility access to actually block apps. Tap to review
                      what that allows.
                    </Text>
                  </Pressable>
                )}

                <Pressable style={styles.addButton} onPress={() => setView('picker')}>
                  <Ionicons name="add" size={18} color={COLORS.textPrimary} />
                  <Text style={styles.addButtonText}>Add Apps</Text>
                </Pressable>

                {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

                {!loading && (
                  <ScrollView
                    style={styles.list}
                    contentContainerStyle={expandedAppId ? styles.listContentExpanded : null}
                  >
                    {apps.map((app) => (
                      <View key={app.id} style={styles.appRow}>
                        <View style={styles.appIdentity}>
                          {iconByPackage[app.package_name] && !brokenIcons[app.package_name] ? (
                            <Image
                              source={{ uri: iconByPackage[app.package_name] }}
                              style={styles.appIcon}
                              resizeMode="contain"
                              onError={() => setBrokenIcons((prev) => ({ ...prev, [app.package_name]: true }))}
                            />
                          ) : (
                            <View style={styles.appIcon}>
                              <Ionicons name="apps-outline" size={16} color={COLORS.textPrimary} />
                            </View>
                          )}
                          <Text style={styles.appLabel} numberOfLines={1}>
                            {app.app_label}
                          </Text>
                        </View>

                        <View style={styles.appControls}>
                          <DailyLimitPicker
                            value={app.daily_limit_minutes}
                            restricted={!!app.restricted}
                            open={expandedAppId === app.id}
                            onToggle={() => setExpandedAppId((id) => (id === app.id ? null : app.id))}
                            onChange={(minutes) => handleLimitChange(app.id, minutes)}
                            onRestrict={() => handleRestrict(app.id)}
                          />
                          <Pressable onPress={() => handleRemove(app.id)} hitSlop={8}>
                            <Ionicons name="trash-outline" size={18} color="rgba(0,0,0,0.4)" />
                          </Pressable>
                        </View>
                      </View>
                    ))}

                    {apps.length === 0 && (
                      <Text style={styles.empty}>No apps added yet. Tap "Add Apps" to choose one.</Text>
                    )}
                  </ScrollView>
                )}

                {!!error && <Text style={styles.error}>{error}</Text>}

                {enabled ? (
                  <Pressable style={styles.turnOffButton} onPress={handleTurnOff} disabled={saving}>
                    <Text style={styles.turnOffText}>{saving ? 'Please wait…' : 'Turn Off Focus Mode'}</Text>
                  </Pressable>
                ) : (
                  <Pressable style={styles.setButton} onPress={handleSetStrictMode} disabled={saving}>
                    <LinearGradient
                      colors={COLORS.indicator}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.setFill}
                    >
                      <Text style={styles.setText}>{saving ? 'Please wait…' : 'Set Focus Mode'}</Text>
                    </LinearGradient>
                  </Pressable>
                )}
              </>
            )}
          </GlassSurface>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '85%',
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 60,
  },
  backText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(34,197,94,0.15)',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#16a34a',
  },
  statusText: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    letterSpacing: 0.5,
    color: '#16a34a',
  },
  accessibilityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(180,83,9,0.1)',
    marginBottom: 14,
  },
  accessibilityBannerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b45309',
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    borderStyle: 'dashed',
    marginBottom: 14,
  },
  addButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  loading: {
    marginVertical: 20,
  },
  list: {
    maxHeight: 280,
  },
  // A daily-limit dropdown renders position:absolute under its row, so it
  // doesn't add to the ScrollView's measured content height on its own —
  // without this, opening one near the bottom of the list gets clipped by
  // the list's maxHeight with no way to scroll down far enough to see it.
  listContentExpanded: {
    paddingBottom: 260,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    marginBottom: 10,
    zIndex: 1,
  },
  appIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  appIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appLabel: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  appControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  empty: {
    paddingVertical: 20,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 4,
    marginBottom: 4,
  },
  setButton: {
    marginTop: 12,
    borderRadius: 14,
    overflow: 'hidden',
  },
  setFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  turnOffButton: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(185,28,28,0.1)',
  },
  turnOffText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#b91c1c',
  },
});
