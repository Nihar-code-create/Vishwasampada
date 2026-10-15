import { useEffect, useState } from 'react';
import { AppState, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { getAppUsageToday, getWeeklyUsage, formatMinutes } from '../lib/screenTime';
import { isAccessibilityServiceEnabled, openAccessibilitySettings } from '../lib/strictModeNative';
import { isScreenTimeAvailable } from '../lib/firstOpen';

const WEEKLY_GRAPH_PREF_KEY = 'screenTime:weeklyGraphEnabled';
const CHART_HEIGHT = 120;

function weekdayLabel(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short' });
}

function WeeklyGraph({ days }) {
  const maxMinutes = Math.max(1, ...days.map((d) => d.minutes));

  return (
    <View style={styles.chartCard}>
      <View style={styles.chartBars}>
        {days.map((day) => {
          const heightPct = Math.max(6, Math.round((day.minutes / maxMinutes) * 100));
          return (
            <View key={day.date} style={styles.chartBarColumn}>
              <View style={styles.chartBarTrack}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 1 }}
                  end={{ x: 0, y: 0 }}
                  style={[styles.chartBarFill, { height: `${heightPct}%` }]}
                />
              </View>
              <Text style={styles.chartBarValue}>{day.minutes > 0 ? formatMinutes(day.minutes) : '–'}</Text>
              <Text style={styles.chartBarLabel}>{weekdayLabel(day.date)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default function ScreenTimeDialog({ visible, onClose }) {
  const [appUsage, setAppUsage] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [accessibilityGranted, setAccessibilityGranted] = useState(true);
  const [weeklyGraphEnabled, setWeeklyGraphEnabled] = useState(false);
  const [weeklyDays, setWeeklyDays] = useState([]);
  const [weeklyLoading, setWeeklyLoading] = useState(false);
  const [available, setAvailable] = useState(true);
  const [brokenIcons, setBrokenIcons] = useState({});

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    isScreenTimeAvailable().then((isAvailable) => {
      if (!cancelled) setAvailable(isAvailable);
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || !available) return;
    let cancelled = false;
    setLoading(true);
    getAppUsageToday().then(({ data, error: usageError }) => {
      if (cancelled) return;
      setAppUsage(data);
      setError(usageError ? usageError.message : '');
      setLoading(false);
    });
    AsyncStorage.getItem(WEEKLY_GRAPH_PREF_KEY).then((value) => {
      if (!cancelled) setWeeklyGraphEnabled(value === 'true');
    });
    return () => {
      cancelled = true;
    };
  }, [visible, available]);

  // Accessibility access can only be granted from Settings, not from inside
  // the app — re-check whenever the dialog opens and whenever the app comes
  // back to the foreground, since that's when the user would be returning.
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

  useEffect(() => {
    if (!visible || !available || !weeklyGraphEnabled) return;
    let cancelled = false;
    setWeeklyLoading(true);
    getWeeklyUsage().then(({ data }) => {
      if (!cancelled) {
        setWeeklyDays(data);
        setWeeklyLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [visible, weeklyGraphEnabled]);

  if (!visible) return null;

  const totalMinutesToday = appUsage.reduce((sum, app) => sum + app.minutes, 0);

  const handleToggleWeeklyGraph = () => {
    const next = !weeklyGraphEnabled;
    setWeeklyGraphEnabled(next);
    AsyncStorage.setItem(WEEKLY_GRAPH_PREF_KEY, next ? 'true' : 'false');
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
            <View style={styles.header}>
              <Text style={styles.title}>Screen Time</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            {!accessibilityGranted && (
              <Pressable style={styles.accessibilityBanner} onPress={openAccessibilitySettings}>
                <Ionicons name="warning-outline" size={16} color="#b45309" />
                <Text style={styles.accessibilityBannerText}>
                  Screen Time needs Accessibility access to track app usage. Tap to enable it.
                </Text>
              </Pressable>
            )}

            <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
              {!available ? (
                <View style={styles.gateCard}>
                  <Ionicons name="hourglass-outline" size={28} color={COLORS.textAccent} />
                  <Text style={styles.gateText}>Screen time monitoring will be shown from tomorrow.</Text>
                  <Text style={styles.gateSubtext}>
                    We've started tracking your app usage today — come back tomorrow to see your first numbers.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.totalCard}>
                    <Text style={styles.totalLabel}>Today</Text>
                    <Text style={styles.totalValue}>{formatMinutes(totalMinutesToday)}</Text>
                  </View>

                  <Pressable style={styles.toggleRow} onPress={handleToggleWeeklyGraph}>
                    <Text style={styles.toggleLabel}>Get Weekly Graph</Text>
                    <View style={[styles.switchTrack, weeklyGraphEnabled && styles.switchTrackOn]}>
                      <View style={[styles.switchThumb, weeklyGraphEnabled && styles.switchThumbOn]} />
                    </View>
                  </Pressable>

                  {weeklyGraphEnabled && (
                    weeklyLoading ? (
                      <Text style={styles.chartLoading}>Loading weekly graph…</Text>
                    ) : weeklyDays.length === 0 ? (
                      <Text style={styles.chartLoading}>No weekly data yet — check back after using your device for a few days.</Text>
                    ) : (
                      <WeeklyGraph days={weeklyDays} />
                    )
                  )}

                  <Text style={styles.sectionTitle}>Every App</Text>

                  {loading && <Text style={styles.empty}>Loading…</Text>}

                  {!loading && !!error && <Text style={styles.error}>{error}</Text>}

                  {!loading && !error && appUsage.length === 0 && (
                    <Text style={styles.empty}>No app usage recorded yet today.</Text>
                  )}

                  {!loading &&
                    !error &&
                    appUsage.map((app) => (
                      <View key={app.packageName} style={styles.appRow}>
                        <View style={styles.appIdentity}>
                          {app.icon && !brokenIcons[app.packageName] ? (
                            <Image
                              source={{ uri: app.icon }}
                              style={styles.appIcon}
                              resizeMode="contain"
                              onError={() => setBrokenIcons((prev) => ({ ...prev, [app.packageName]: true }))}
                            />
                          ) : (
                            <View style={styles.appIcon}>
                              <Ionicons name="apps-outline" size={16} color={COLORS.textPrimary} />
                            </View>
                          )}
                          <Text style={styles.appLabel} numberOfLines={1}>
                            {app.label}
                          </Text>
                        </View>
                        <Text style={styles.appTime}>{formatMinutes(app.minutes)}</Text>
                      </View>
                    ))}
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
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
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
  scroll: {
    maxHeight: 460,
  },
  scrollContent: {
    paddingBottom: 4,
  },
  gateCard: {
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    padding: 24,
  },
  gateText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  gateSubtext: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
  },
  totalCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    padding: 16,
    alignItems: 'center',
    marginBottom: 14,
  },
  totalLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 4,
  },
  totalValue: {
    fontFamily: FONTS.bold,
    fontSize: 26,
    color: COLORS.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 4,
  },
  toggleLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.15)',
    padding: 3,
    justifyContent: 'center',
  },
  switchTrackOn: {
    backgroundColor: COLORS.textAccent,
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ffffff',
  },
  switchThumbOn: {
    transform: [{ translateX: 18 }],
  },
  chartLoading: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
    textAlign: 'center',
    paddingVertical: 20,
  },
  chartCard: {
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    padding: 14,
    marginTop: 10,
    marginBottom: 16,
  },
  chartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: CHART_HEIGHT,
  },
  chartBarColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
  },
  chartBarTrack: {
    width: 14,
    height: CHART_HEIGHT - 34,
    borderRadius: 7,
    backgroundColor: 'rgba(0,0,0,0.08)',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBarFill: {
    width: '100%',
    borderRadius: 7,
  },
  chartBarValue: {
    marginTop: 6,
    fontFamily: FONTS.semiBold,
    fontSize: 9,
    color: COLORS.textPrimary,
  },
  chartBarLabel: {
    marginTop: 2,
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: 'rgba(0,0,0,0.5)',
  },
  sectionTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 10,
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
  appTime: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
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
    textAlign: 'center',
    paddingVertical: 12,
  },
});
