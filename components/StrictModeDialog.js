import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import DailyLimitPicker from './DailyLimitPicker';
import AppPickerDialog from './AppPickerDialog';
import PinDialog from './PinDialog';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import {
  getStrictModeApps,
  addStrictModeApp,
  updateStrictModeAppLimit,
  removeStrictModeApp,
  setStrictModeEnabled,
  hasStrictModePin,
  setStrictModePin,
} from '../lib/strictMode';

const DEFAULT_LIMIT_MINUTES = 60;

export default function StrictModeDialog({ visible, onClose }) {
  const { user, profile, refreshProfile } = useAuth();
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pinCreateOpen, setPinCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const enabled = !!profile?.strict_mode_enabled;

  useEffect(() => {
    if (!visible || !user?.id) return;
    let cancelled = false;
    setLoading(true);
    getStrictModeApps(user.id).then(({ data }) => {
      if (!cancelled) {
        setApps(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [visible, user?.id]);

  if (!visible) return null;

  const handlePick = async (pickedApp) => {
    setPickerOpen(false);
    const { data, error: addError } = await addStrictModeApp(user.id, {
      packageName: pickedApp.packageName,
      appLabel: pickedApp.label,
      dailyLimitMinutes: DEFAULT_LIMIT_MINUTES,
    });
    if (addError) {
      setError('Could not add that app. Try again.');
      return;
    }
    setApps((prev) => [...prev, data]);
  };

  const handleLimitChange = async (appId, minutes) => {
    setApps((prev) => prev.map((app) => (app.id === appId ? { ...app, daily_limit_minutes: minutes } : app)));
    await updateStrictModeAppLimit(appId, minutes);
  };

  const handleRemove = async (appId) => {
    setApps((prev) => prev.filter((app) => app.id !== appId));
    await removeStrictModeApp(appId);
  };

  const handleTurnOff = async () => {
    setSaving(true);
    setError('');
    const { error: disableError } = await setStrictModeEnabled(user.id, false);
    setSaving(false);
    if (disableError) {
      setError('Could not turn off Strict Mode. Try again.');
      return;
    }
    await refreshProfile();
  };

  const handleSetStrictMode = async () => {
    if (apps.length === 0) {
      setError('Add at least one app first.');
      return;
    }
    setError('');
    setSaving(true);
    const { hasPin } = await hasStrictModePin(user.id);
    setSaving(false);

    if (!hasPin) {
      setPinCreateOpen(true);
      return;
    }

    setSaving(true);
    const { error: enableError } = await setStrictModeEnabled(user.id, true);
    setSaving(false);
    if (enableError) {
      setError('Could not turn on Strict Mode. Try again.');
      return;
    }
    await refreshProfile();
  };

  const handleCreatePin = async (pin) => {
    const { error: pinError } = await setStrictModePin(user.id, pin);
    if (pinError) return { error: new Error('Could not save your PIN. Try again.') };

    const { error: enableError } = await setStrictModeEnabled(user.id, true);
    if (enableError) return { error: new Error('Could not turn on Strict Mode. Try again.') };

    await refreshProfile();
    setPinCreateOpen(false);
    return { error: null };
  };

  return (
    <>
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
              <View style={styles.header}>
                <View style={styles.headerTitleRow}>
                  <Text style={styles.title}>Strict Mode</Text>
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

              <Pressable style={styles.addButton} onPress={() => setPickerOpen(true)}>
                <Ionicons name="add" size={18} color={COLORS.textPrimary} />
                <Text style={styles.addButtonText}>Add Apps</Text>
              </Pressable>

              {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

              {!loading && (
                <ScrollView style={styles.list}>
                  {apps.map((app) => (
                    <View key={app.id} style={styles.appRow}>
                      <View style={styles.appIdentity}>
                        <View style={styles.appIcon}>
                          <Ionicons name="apps-outline" size={16} color={COLORS.textPrimary} />
                        </View>
                        <Text style={styles.appLabel} numberOfLines={1}>
                          {app.app_label}
                        </Text>
                      </View>

                      <View style={styles.appControls}>
                        <DailyLimitPicker
                          value={app.daily_limit_minutes}
                          onChange={(minutes) => handleLimitChange(app.id, minutes)}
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
                  <Text style={styles.turnOffText}>{saving ? 'Please wait…' : 'Turn Off Strict Mode'}</Text>
                </Pressable>
              ) : (
                <Pressable style={styles.setButton} onPress={handleSetStrictMode} disabled={saving}>
                  <LinearGradient
                    colors={COLORS.indicator}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.setFill}
                  >
                    <Text style={styles.setText}>{saving ? 'Please wait…' : 'Set Strict Mode'}</Text>
                  </LinearGradient>
                </Pressable>
              )}
            </GlassSurface>
          </View>
        </View>
      </Modal>

      <AppPickerDialog
        visible={pickerOpen}
        excludePackages={apps.map((app) => app.package_name)}
        onPick={handlePick}
        onClose={() => setPickerOpen(false)}
      />

      <PinDialog
        visible={pinCreateOpen}
        mode="create"
        title="Create a Strict Mode PIN"
        subtitle="You'll need this 6-digit PIN to reopen or turn off Strict Mode."
        onSubmit={handleCreatePin}
        onClose={() => setPinCreateOpen(false)}
      />
    </>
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
