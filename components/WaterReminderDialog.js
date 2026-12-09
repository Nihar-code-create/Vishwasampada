import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import TimeStepper from './TimeStepper';
import AlarmSoundPicker from './AlarmSoundPicker';
import { COLORS, FONTS } from '../constants/theme';
import {
  applySchedule,
  cancelAll,
  computeSchedule,
  getSettings,
  requestFullScreenIntentAccess,
  requestNotificationPermission,
  saveSettings,
  syncAlarmSoundToNative,
} from '../lib/waterReminders';

const GOAL_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const DEFAULT_WAKE = { hour: 6, minute: 0 };
const DEFAULT_SLEEP = { hour: 22, minute: 0 };
const DEFAULT_GOAL = 5;

function formatTime(hour, minute) {
  const period = hour >= 12 ? 'PM' : 'AM';
  let hour12 = hour % 12;
  if (hour12 === 0) hour12 = 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

// Every sub-view (wizard steps, summary) renders inside this single Modal
// rather than opening one of its own — same reasoning as StrictModeDialog:
// Android doesn't reliably deliver touches to a second stacked Modal.
export default function WaterReminderDialog({ visible, onClose }) {
  const [settings, setSettings] = useState(null);
  const [view, setView] = useState('summary'); // 'summary' | 'wizardTime' | 'wizardGoal'
  const [wake, setWake] = useState(DEFAULT_WAKE);
  const [sleep, setSleep] = useState(DEFAULT_SLEEP);
  const [goalLiters, setGoalLiters] = useState(DEFAULT_GOAL);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    getSettings().then((s) => {
      if (cancelled) return;
      setSettings(s);
      setWake({ hour: s.wakeHour, minute: s.wakeMinute });
      setSleep({ hour: s.sleepHour, minute: s.sleepMinute });
      setGoalLiters(s.goalLiters);
      setView(s.onboarded ? 'summary' : 'wizardTime');
      setError('');
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  if (!visible || !settings) {
    return visible ? (
      <Modal visible transparent animationType="fade">
        <View style={styles.modalRoot}>
          <ActivityIndicator color="#ffffff" />
        </View>
      </Modal>
    ) : null;
  }

  const startEdit = () => {
    setWake({ hour: settings.wakeHour, minute: settings.wakeMinute });
    setSleep({ hour: settings.sleepHour, minute: settings.sleepMinute });
    setGoalLiters(settings.goalLiters);
    setError('');
    setView('wizardTime');
  };

  // Resolves once the user has either been taken to the settings screen or
  // declined. Never blocks enabling reminders - the alarm works either
  // way, just less dramatically.
  const promptFullScreenAccess = () => {
    if (Platform.OS !== 'android' || settings.fullScreenPromptShown) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      Alert.alert(
        'Let the alarm show full screen',
        'Android needs one extra permission for your water alarm to take over the lock screen instead of appearing as a banner. You can turn it on for Vishwasampada on the next screen.',
        [
          { text: 'Not now', style: 'cancel', onPress: () => resolve() },
          { text: 'Continue', onPress: () => requestFullScreenIntentAccess().then(() => resolve()) },
        ],
        { cancelable: false }
      );
    });
  };

  const finishWizard = async () => {
    setError('');
    setSaving(true);

    const { granted, error: permError } = await requestNotificationPermission();
    if (permError && !granted) {
      setSaving(false);
      setError(permError.message);
      return;
    }

    // No exact-alarm trip to system Settings any more: the app no longer
    // requests SCHEDULE_EXACT_ALARM at all (see lib/waterReminders.js),
    // so there would be nothing on that screen to grant.
    //
    // Full-screen access is different, and is still worth one ask: without
    // it the alarm rings as an ordinary heads-up notification instead of
    // taking over the lock screen. Asked once, with the reason first,
    // since landing on a bare settings screen reads as a bug.
    await promptFullScreenAccess();

    const next = {
      ...settings,
      onboarded: true,
      enabled: true,
      fullScreenPromptShown: true,
      wakeHour: wake.hour,
      wakeMinute: wake.minute,
      sleepHour: sleep.hour,
      sleepMinute: sleep.minute,
      goalLiters,
    };
    const { settings: applied, error: scheduleError } = await applySchedule(next);
    setSaving(false);

    if (scheduleError) {
      setError(scheduleError.message);
      return;
    }
    setSettings(applied);
    setView('summary');
  };

  const handleToggleEnabled = async () => {
    setError('');
    setSaving(true);
    if (settings.enabled) {
      const { settings: updated, error: cancelError } = await cancelAll();
      setSaving(false);
      if (cancelError) {
        setError(cancelError.message);
        return;
      }
      // cancelAll persists enabled: false itself now.
      setSettings(updated);
    } else {
      const { granted, error: permError } = await requestNotificationPermission();
      if (permError && !granted) {
        setSaving(false);
        setError(permError.message);
        return;
      }
      const { settings: applied, error: scheduleError } = await applySchedule({ ...settings, enabled: true });
      setSaving(false);
      if (scheduleError) {
        setError(scheduleError.message);
        return;
      }
      setSettings(applied);
    }
  };

  // Sound choice doesn't affect the schedule itself (no need to
  // reschedule) — just saves, and pushes the new choice straight to the
  // native alarm bridge so the very next ring already uses it rather than
  // waiting for some later reschedule to pick it up.
  const handleSelectPresetSound = async (alarmSoundId) => {
    const updated = {
      ...settings,
      alarmSoundId,
      customAlarmUri: null,
      customAlarmName: null,
    };
    setSettings(updated);
    await saveSettings(updated);
    await syncAlarmSoundToNative(updated);
  };

  const handleSelectCustomSound = async (customAlarmUri, customAlarmName) => {
    const updated = { ...settings, customAlarmUri, customAlarmName };
    setSettings(updated);
    await saveSettings(updated);
    await syncAlarmSoundToNative(updated);
  };

  const preview = computeSchedule({
    wakeHour: wake.hour,
    wakeMinute: wake.minute,
    sleepHour: sleep.hour,
    sleepMinute: sleep.minute,
    goalLiters,
  });
  const summarySchedule = settings.onboarded
    ? computeSchedule({
        wakeHour: settings.wakeHour,
        wakeMinute: settings.wakeMinute,
        sleepHour: settings.sleepHour,
        sleepMinute: settings.sleepMinute,
        goalLiters: settings.goalLiters,
      })
    : [];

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
            <View style={styles.header}>
              <Text style={styles.title}>Water Reminders</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {view === 'wizardTime' && (
                <>
                  <Text style={styles.stepLabel}>When do you usually wake up and sleep?</Text>
                  <View style={styles.timeRow}>
                    <TimeStepper label="Wake up" hour={wake.hour} minute={wake.minute} onChange={setWake} />
                    <TimeStepper label="Sleep" hour={sleep.hour} minute={sleep.minute} onChange={setSleep} />
                  </View>

                  <Pressable style={styles.primaryButton} onPress={() => setView('wizardGoal')}>
                    <LinearGradient
                      colors={COLORS.indicator}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.primaryFill}
                    >
                      <Text style={styles.primaryText}>Next</Text>
                    </LinearGradient>
                  </Pressable>
                </>
              )}

              {view === 'wizardGoal' && (
                <>
                  <Text style={styles.stepLabel}>Daily water goal</Text>
                  <Text style={styles.hint}>Suggested: 5 litres. You can pick anywhere from 1 to 10.</Text>

                  <View style={styles.chipGrid}>
                    {GOAL_OPTIONS.map((liters) => (
                      <Pressable
                        key={liters}
                        style={[styles.chip, liters === goalLiters && styles.chipActive]}
                        onPress={() => setGoalLiters(liters)}
                      >
                        <Text style={[styles.chipText, liters === goalLiters && styles.chipTextActive]}>
                          {liters}L
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  <Text style={styles.previewText}>
                    That's about {preview.length} reminders a day, ~{preview[0]?.amountMl ?? 0} mL each.
                  </Text>

                  {!!error && <Text style={styles.error}>{error}</Text>}

                  <Pressable style={styles.primaryButton} onPress={finishWizard} disabled={saving}>
                    <LinearGradient
                      colors={COLORS.indicator}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.primaryFill}
                    >
                      {saving ? (
                        <ActivityIndicator color="#1c1408" />
                      ) : (
                        <Text style={styles.primaryText}>{settings.onboarded ? 'Save' : 'Start Reminders'}</Text>
                      )}
                    </LinearGradient>
                  </Pressable>
                </>
              )}

              {view === 'summary' && (
                <>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Wake up</Text>
                    <Text style={styles.summaryValue}>{formatTime(settings.wakeHour, settings.wakeMinute)}</Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Sleep</Text>
                    <Text style={styles.summaryValue}>{formatTime(settings.sleepHour, settings.sleepMinute)}</Text>
                  </View>
                  <View style={styles.summaryRow}>
                    <Text style={styles.summaryLabel}>Daily goal</Text>
                    <Text style={styles.summaryValue}>{settings.goalLiters} L</Text>
                  </View>

                  <Text style={styles.previewText}>
                    {summarySchedule.length} reminders a day, ~{summarySchedule[0]?.amountMl ?? 0} mL each.
                  </Text>

                  <Text style={styles.stepLabel}>Alarm sound</Text>
                  <AlarmSoundPicker
                    alarmSoundId={settings.alarmSoundId}
                    customAlarmUri={settings.customAlarmUri}
                    customAlarmName={settings.customAlarmName}
                    onSelectPreset={handleSelectPresetSound}
                    onSelectCustom={handleSelectCustomSound}
                  />

                  {!!error && <Text style={styles.error}>{error}</Text>}

                  <View style={styles.linkRow}>
                    <Pressable style={styles.editLink} onPress={startEdit}>
                      <Ionicons name="create-outline" size={14} color={COLORS.textAccent} />
                      <Text style={styles.editLinkText}>Edit</Text>
                    </Pressable>

                    {/* Still reachable after the one-time prompt, for
                        anyone who declined then or revoked it later. */}
                    {Platform.OS === 'android' && (
                      <Pressable
                        style={styles.editLink}
                        onPress={async () => {
                          await requestFullScreenIntentAccess();
                          const updated = { ...settings, fullScreenPromptShown: true };
                          setSettings(updated);
                          await saveSettings(updated);
                        }}
                      >
                        <Ionicons name="phone-portrait-outline" size={14} color={COLORS.textAccent} />
                        <Text style={styles.editLinkText}>Full-screen alarm</Text>
                      </Pressable>
                    )}
                  </View>

                  <Pressable
                    style={settings.enabled ? styles.turnOffButton : styles.primaryButton}
                    onPress={handleToggleEnabled}
                    disabled={saving}
                  >
                    {settings.enabled ? (
                      <Text style={styles.turnOffText}>
                        {saving ? 'Please wait…' : 'Turn Off Water Reminders'}
                      </Text>
                    ) : (
                      <LinearGradient
                        colors={COLORS.indicator}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.primaryFill}
                      >
                        <Text style={styles.primaryText}>
                          {saving ? 'Please wait…' : 'Turn On Water Reminders'}
                        </Text>
                      </LinearGradient>
                    )}
                  </Pressable>
                </>
              )}
            </ScrollView>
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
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
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  scroll: {
    maxHeight: 440,
  },
  stepLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: 16,
  },
  hint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    marginBottom: 14,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
  },
  chip: {
    width: 52,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  chipActive: {
    backgroundColor: COLORS.textAccent,
  },
  chipText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  chipTextActive: {
    color: '#1c1408',
  },
  previewText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.55)',
    textAlign: 'center',
    marginBottom: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  summaryLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
  summaryValue: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
  },
  editLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 14,
    marginBottom: 16,
  },
  editLinkText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textAccent,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    textAlign: 'center',
    marginBottom: 10,
  },
  primaryButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  primaryFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
  turnOffButton: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(185,28,28,0.1)',
  },
  turnOffText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#b91c1c',
  },
});
