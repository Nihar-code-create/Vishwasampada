import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import ConfirmDialog from './ConfirmDialog';
import TimeStepper from './TimeStepper';
import { COLORS, FONTS } from '../constants/theme';
import { createHomeBanner, deleteHomeBanner, fetchHomeBannerAdmin } from '../lib/homeBanner';

const DURATION_OPTIONS = [
  { key: '12h', label: '12 Hours' },
  { key: '24h', label: '24 Hours' },
  { key: 'custom', label: 'Custom' },
];

// Imported lazily, same reasoning as elsewhere: these native modules only
// exist once the app has been rebuilt with them included.
async function pickBannerImage() {
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Banner upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a banner.') };
  }
  // A fixed wide aspect — same locked-crop convention as books/videos/services.
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 9],
    quality: 0.85,
  });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };

  let ImageManipulator, SaveFormat;
  try {
    ({ ImageManipulator, SaveFormat } = await import('expo-image-manipulator'));
  } catch {
    return { error: new Error('Banner upload needs an app update. Please try again after the app is updated.') };
  }
  const rendered = await ImageManipulator.manipulate(result.assets[0].uri).resize({ width: 1280 }).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  return { asset: { uri: result.assets[0].uri, base64: saved.base64, mimeType: 'image/jpeg' }, error: null };
}

// The app's users and mods are India-based, so all "current time" and
// schedule-start math is anchored to IST rather than whatever timezone the
// mod's own device happens to be set to. IST is a fixed UTC+5:30 offset
// with no DST, so a plain minute offset is all that's needed — no Intl
// timezone database lookup required.
const REGION_OFFSET_MINUTES = 5 * 60 + 30;

// Current wall-clock date/time in IST, read via UTC getters on a
// shifted instant so the result doesn't depend on the device's own
// timezone setting.
function getIstNow() {
  return new Date(Date.now() + REGION_OFFSET_MINUTES * 60000);
}

// Builds the real UTC instant for a given IST wall-clock day-offset +
// hour/minute, anchored to the current IST date rather than the device's
// local date.
function istWallClockToUtcIso(dayOffset, hour, minute) {
  const istNow = getIstNow();
  const wallMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + dayOffset,
    hour,
    minute,
    0,
    0
  );
  return new Date(wallMs - REGION_OFFSET_MINUTES * 60000).toISOString();
}

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
  const time = d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  return `${date} ${time} IST`;
}

const EMPTY_CLOCK = { hour: 9, minute: 0 };

// Mod-only. Opening this always checks for a currently stored banner (live,
// scheduled, or quietly expired but not yet deleted) so it can be replaced
// or deleted from here — publishing a new one always replaces it server-side.
export default function GiveUpdateDialog({ visible, onClose, onSaved }) {
  const { height: windowHeight } = useWindowDimensions();
  const [current, setCurrent] = useState(null);
  const [loadingCurrent, setLoadingCurrent] = useState(false);

  const [asset, setAsset] = useState(null);
  const [picking, setPicking] = useState(false);
  const [durationMode, setDurationMode] = useState('12h');
  const [days, setDays] = useState('0');
  const [hours, setHours] = useState('1');
  const [minutes, setMinutes] = useState('0');
  const [scheduleStart, setScheduleStart] = useState(false);
  const [startInDays, setStartInDays] = useState('0');
  const [startClock, setStartClock] = useState(EMPTY_CLOCK);

  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoadingCurrent(true);
    fetchHomeBannerAdmin().then(({ banner }) => {
      setCurrent(banner);
      setLoadingCurrent(false);
    });
  }, [visible]);

  if (!visible) return null;

  const reset = () => {
    setAsset(null);
    setDurationMode('12h');
    setDays('0');
    setHours('1');
    setMinutes('0');
    setScheduleStart(false);
    setStartInDays('0');
    setStartClock(EMPTY_CLOCK);
    setError('');
  };

  const requestClose = () => {
    if (submitting || deleting) return;
    if (asset) {
      setConfirmExitOpen(true);
      return;
    }
    reset();
    onClose();
  };

  const confirmExit = () => {
    setConfirmExitOpen(false);
    reset();
    onClose();
  };

  const handlePick = async () => {
    setError('');
    setPicking(true);
    const { asset: picked, error: pickError } = await pickBannerImage();
    setPicking(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (picked) setAsset(picked);
  };

  const handleDeleteCurrent = async () => {
    setDeleting(true);
    const { error: deleteError } = await deleteHomeBanner();
    setDeleting(false);
    setDeleteConfirmOpen(false);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete the current update.');
      return;
    }
    setCurrent(null);
    onSaved?.(null);
  };

  const handleSubmit = async () => {
    setError('');
    if (!asset) {
      setError('Please choose a banner image.');
      return;
    }
    if (durationMode === 'custom') {
      const totalMinutes = (parseInt(days, 10) || 0) * 1440 + (parseInt(hours, 10) || 0) * 60 + (parseInt(minutes, 10) || 0);
      if (totalMinutes <= 0) {
        setError('Choose a duration greater than zero.');
        return;
      }
    }

    let startAt;
    if (durationMode === 'custom' && scheduleStart) {
      startAt = istWallClockToUtcIso(parseInt(startInDays, 10) || 0, startClock.hour, startClock.minute);
    }

    setSubmitting(true);
    const { banner, error: createError } = await createHomeBanner({
      imageBase64: asset.base64,
      mimeType: asset.mimeType,
      durationMode,
      days: parseInt(days, 10) || 0,
      hours: parseInt(hours, 10) || 0,
      minutes: parseInt(minutes, 10) || 0,
      startAt,
    });
    setSubmitting(false);

    if (createError) {
      setError(createError.message || 'Could not publish the update.');
      return;
    }

    onSaved?.(banner);
    reset();
    onClose();
  };

  const currentStatus = current
    ? new Date(current.startsAt).getTime() > Date.now()
      ? `Scheduled to start ${formatWhen(current.startsAt)}`
      : `Live until ${formatWhen(current.endsAt)}`
    : null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={requestClose}>
      <Pressable style={styles.backdrop} onPress={requestClose} />

      <KeyboardAvoidingView
        style={styles.centerWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
      >
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Give an Update</Text>
            <Pressable onPress={requestClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.5) }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {loadingCurrent && <ActivityIndicator style={styles.currentLoading} />}

            {!loadingCurrent && current && (
              <View style={styles.currentRow}>
                <View style={styles.currentInfo}>
                  <Text style={styles.currentLabel}>Current update</Text>
                  <Text style={styles.currentStatus}>{currentStatus}</Text>
                </View>
                <Pressable
                  style={styles.deleteCurrentButton}
                  onPress={() => setDeleteConfirmOpen(true)}
                  disabled={deleting}
                >
                  {deleting ? (
                    <ActivityIndicator size="small" color="#b91c1c" />
                  ) : (
                    <Text style={styles.deleteCurrentText}>Delete</Text>
                  )}
                </Pressable>
              </View>
            )}

            <Pressable style={styles.imagePicker} onPress={handlePick} disabled={picking}>
              {asset ? (
                <Image source={{ uri: asset.uri }} style={styles.imagePreview} resizeMode="cover" />
              ) : (
                <View style={styles.imagePlaceholder}>
                  {picking ? (
                    <ActivityIndicator color="rgba(0,0,0,0.5)" />
                  ) : (
                    <>
                      <Ionicons name="cloud-upload-outline" size={26} color="rgba(0,0,0,0.45)" />
                      <Text style={styles.imagePlaceholderText}>Choose a banner image (16:9)</Text>
                    </>
                  )}
                </View>
              )}
              {asset && !picking && (
                <View style={styles.changeBadge}>
                  <Text style={styles.changeBadgeText}>Change</Text>
                </View>
              )}
            </Pressable>

            <Text style={styles.sectionLabel}>Display for</Text>
            <View style={styles.tabs}>
              {DURATION_OPTIONS.map((opt) => (
                <Pressable key={opt.key} style={styles.tab} onPress={() => setDurationMode(opt.key)}>
                  <Text style={[styles.tabText, durationMode === opt.key && styles.tabTextActive]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>

            {durationMode === 'custom' && (
              <>
                <View style={styles.row}>
                  <View style={styles.numField}>
                    <Text style={styles.numLabel}>Days</Text>
                    <TextInput style={styles.numInput} keyboardType="number-pad" value={days} onChangeText={setDays} />
                  </View>
                  <View style={styles.numField}>
                    <Text style={styles.numLabel}>Hours</Text>
                    <TextInput style={styles.numInput} keyboardType="number-pad" value={hours} onChangeText={setHours} />
                  </View>
                  <View style={styles.numField}>
                    <Text style={styles.numLabel}>Minutes</Text>
                    <TextInput style={styles.numInput} keyboardType="number-pad" value={minutes} onChangeText={setMinutes} />
                  </View>
                </View>

                <View style={styles.tabs}>
                  <Pressable style={styles.tab} onPress={() => setScheduleStart(false)}>
                    <Text style={[styles.tabText, !scheduleStart && styles.tabTextActive]}>Start Now</Text>
                  </Pressable>
                  <Pressable style={styles.tab} onPress={() => setScheduleStart(true)}>
                    <Text style={[styles.tabText, scheduleStart && styles.tabTextActive]}>Schedule Start</Text>
                  </Pressable>
                </View>

                {scheduleStart && (
                  <View style={styles.scheduleRow}>
                    <View style={styles.numField}>
                      <Text style={styles.numLabel}>In Days</Text>
                      <TextInput
                        style={styles.numInput}
                        keyboardType="number-pad"
                        value={startInDays}
                        onChangeText={setStartInDays}
                      />
                    </View>
                    <TimeStepper label="At" hour={startClock.hour} minute={startClock.minute} onChange={setStartClock} />
                  </View>
                )}
              </>
            )}

            {!!error && <Text style={styles.error}>{error}</Text>}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={submitting || picking}>
              <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.submitFill}>
                {submitting ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.submitText}>Publish Update</Text>}
              </LinearGradient>
            </Pressable>
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={deleteConfirmOpen}
        title="Delete this update?"
        message="This removes the banner from everyone's Home page immediately."
        confirmLabel={deleting ? 'Deleting...' : 'Delete'}
        cancelLabel="Cancel"
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={handleDeleteCurrent}
      />

      <ConfirmDialog
        visible={confirmExitOpen}
        title="Discard this update?"
        message="The image you chose will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onCancel={() => setConfirmExitOpen(false)}
        onConfirm={confirmExit}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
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
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  currentLoading: {
    marginBottom: 10,
  },
  currentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginBottom: 14,
  },
  currentInfo: {
    flex: 1,
  },
  currentLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.45)',
  },
  currentStatus: {
    marginTop: 2,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  deleteCurrentButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(185,28,28,0.4)',
  },
  deleteCurrentText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#b91c1c',
  },
  imagePicker: {
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 14,
  },
  imagePreview: {
    width: '100%',
    aspectRatio: 16 / 9,
  },
  imagePlaceholder: {
    width: '100%',
    aspectRatio: 16 / 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.05)',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    borderStyle: 'dashed',
  },
  imagePlaceholderText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
  },
  changeBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  changeBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#ffffff',
  },
  sectionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 6,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.06)',
    borderRadius: 12,
    padding: 4,
    marginBottom: 10,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
  },
  tabTextActive: {
    color: COLORS.textPrimary,
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  numField: {
    flex: 1,
    gap: 4,
  },
  numLabel: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.5)',
  },
  numInput: {
    height: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 12,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 14,
    marginBottom: 10,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  footer: {
    paddingTop: 12,
  },
  submitButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  submitFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
