import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { ALARM_SOUNDS } from '../constants/alarmSounds';

// Imported lazily, same reasoning as elsewhere in this codebase: this
// native module only exists once the app has been rebuilt with it
// included, and a top-level import would crash older builds.
async function pickAudioFile() {
  let DocumentPicker;
  try {
    DocumentPicker = await import('expo-document-picker');
  } catch {
    return { error: new Error('Uploading a sound needs an app update. Please try again after the app is updated.') };
  }
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.[0]) return { uri: null, name: null, error: null };
  const picked = result.assets[0];
  return { uri: picked.uri, name: picked.name, mimeType: picked.mimeType || 'audio/mpeg', error: null };
}

// Two sound sources, kept mutually exclusive by this component (picking one
// clears the other in the parent's settings): the app's built-in presets,
// and a file the user uploads from their own device (private to them).
// Tapping any row both selects it and plays a short preview so the user can
// hear it first.
export default function AlarmSoundPicker({
  alarmSoundId,
  customAlarmUri,
  customAlarmName,
  onSelectPreset,
  onSelectCustom,
}) {
  const playerRef = useRef(null);
  const [playingId, setPlayingId] = useState(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');

  const stopPreview = () => {
    if (playerRef.current) {
      playerRef.current.pause();
      playerRef.current.remove();
      playerRef.current = null;
    }
    setPlayingId(null);
  };

  useEffect(() => stopPreview, []);

  const preview = async (id, uri) => {
    stopPreview();
    let audio;
    try {
      audio = await import('expo-audio');
    } catch {
      setError('Preview needs an app update. Please try again after the app is updated.');
      return;
    }
    const player = audio.createAudioPlayer(uri);
    player.play();
    playerRef.current = player;
    setPlayingId(id);
  };

  const handleSelectPreset = (sound) => {
    setError('');
    onSelectPreset(sound.id);
    preview(sound.id, sound.url);
  };

  const handleUploadPersonal = async () => {
    setError('');
    setPicking(true);
    const { uri, name, error: pickError } = await pickAudioFile();
    setPicking(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!uri) return;
    onSelectCustom(uri, name);
    preview('custom', uri);
  };

  return (
    <View style={styles.wrap}>
      <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator={false}>
        {ALARM_SOUNDS.map((sound) => {
          const active = !customAlarmUri && alarmSoundId === sound.id;
          return (
            <Pressable
              key={sound.id}
              style={[styles.row, active && styles.rowActive]}
              onPress={() => handleSelectPreset(sound)}
            >
              <Ionicons
                name={playingId === sound.id ? 'volume-high' : 'musical-note-outline'}
                size={16}
                color={active ? '#1c1408' : 'rgba(0,0,0,0.5)'}
              />
              <Text style={[styles.rowText, active && styles.rowTextActive]} numberOfLines={1}>
                {sound.label}
              </Text>
              {active && <Ionicons name="checkmark" size={16} color="#1c1408" />}
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable
        style={[styles.row, styles.uploadRow, !!customAlarmUri && styles.rowActive]}
        onPress={handleUploadPersonal}
        disabled={picking}
      >
        {picking ? (
          <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
        ) : (
          <Ionicons name="cloud-upload-outline" size={16} color={customAlarmUri ? '#1c1408' : 'rgba(0,0,0,0.5)'} />
        )}
        <Text style={[styles.rowText, !!customAlarmUri && styles.rowTextActive]} numberOfLines={1}>
          {customAlarmUri ? customAlarmName || 'Uploaded sound' : 'Upload from device'}
        </Text>
        {!!customAlarmUri && <Ionicons name="checkmark" size={16} color="#1c1408" />}
      </Pressable>

      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  list: {
    maxHeight: 220,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 6,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  rowActive: {
    backgroundColor: COLORS.textAccent,
  },
  rowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  rowTextActive: {
    fontFamily: FONTS.semiBold,
    color: '#1c1408',
  },
  uploadRow: {
    marginTop: 2,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    borderStyle: 'dashed',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
  },
});
