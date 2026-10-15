import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { ALARM_SOUNDS } from '../constants/alarmSounds';
import { useAuth } from '../contexts/AuthContext';
import { createAlarmSound, deleteAlarmSound, fetchAlarmSounds, presignAndUploadAlarmSound } from '../lib/alarmSounds';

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

// Three sound sources, kept mutually exclusive by this component (picking
// one clears the others in the parent's settings): the app's 10 built-in
// presets, ringtones a mod has uploaded for everyone, and a file the user
// uploads from their own device (private to them). Tapping any row both
// selects it and plays a short preview so the user can hear it first.
export default function AlarmSoundPicker({
  alarmSoundId,
  customAlarmUri,
  customAlarmName,
  serverAlarmSoundId,
  onSelectPreset,
  onSelectCustom,
  onSelectServer,
}) {
  const { isAdmin } = useAuth();
  const playerRef = useRef(null);
  const [playingId, setPlayingId] = useState(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');

  const [serverSounds, setServerSounds] = useState([]);
  const [loadingServer, setLoadingServer] = useState(true);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadLabel, setUploadLabel] = useState('');
  const [uploadAsset, setUploadAsset] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchAlarmSounds().then(({ sounds, error: loadError }) => {
      if (cancelled) return;
      setServerSounds(sounds);
      if (loadError) setError(loadError.message || 'Could not load shared ringtones.');
      setLoadingServer(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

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

  const handleSelectServer = (sound) => {
    setError('');
    onSelectServer(sound.id, sound.label);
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

  const handleDeleteServerSound = async (id) => {
    setError('');
    setDeletingId(id);
    const { error: deleteError } = await deleteAlarmSound(id);
    setDeletingId(null);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete this ringtone.');
      return;
    }
    setServerSounds((prev) => prev.filter((s) => s.id !== id));
    if (playingId === id) stopPreview();
  };

  const openUploadForm = () => {
    setError('');
    setUploadLabel('');
    setUploadAsset(null);
    setUploadOpen(true);
  };

  const handlePickForUpload = async () => {
    setError('');
    setPicking(true);
    const { uri, name, mimeType, error: pickError } = await pickAudioFile();
    setPicking(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!uri) return;
    setUploadAsset({ uri, name, mimeType });
  };

  const handleSubmitUpload = async () => {
    const label = uploadLabel.trim();
    if (!label) {
      setError('Please name this ringtone.');
      return;
    }
    if (!uploadAsset) {
      setError('Please choose an audio file.');
      return;
    }

    setError('');
    setUploading(true);
    setUploadProgress(0);
    try {
      const s3Key = await presignAndUploadAlarmSound(uploadAsset.uri, uploadAsset.mimeType, setUploadProgress);
      const { sound, error: createError } = await createAlarmSound({ label, s3Key });
      setUploading(false);
      setUploadProgress(null);
      if (createError) {
        setError(createError.message || 'Could not upload this ringtone.');
        return;
      }
      setServerSounds((prev) => [sound, ...prev]);
      setUploadOpen(false);
    } catch (uploadErr) {
      setUploading(false);
      setUploadProgress(null);
      setError(uploadErr.message || 'Could not upload this ringtone.');
    }
  };

  return (
    <View style={styles.wrap}>
      <ScrollView style={styles.list} nestedScrollEnabled showsVerticalScrollIndicator={false}>
        {ALARM_SOUNDS.map((sound) => {
          const active = !customAlarmUri && !serverAlarmSoundId && alarmSoundId === sound.id;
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

        {loadingServer && <ActivityIndicator style={styles.serverLoading} size="small" />}

        {!loadingServer && serverSounds.length > 0 && (
          <>
            <Text style={styles.sectionLabel}>Shared ringtones</Text>
            {serverSounds.map((sound) => {
              const active = !customAlarmUri && serverAlarmSoundId === sound.id;
              return (
                <Pressable
                  key={sound.id}
                  style={[styles.row, active && styles.rowActive]}
                  onPress={() => handleSelectServer(sound)}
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
                  {isAdmin && (
                    <Pressable
                      onPress={() => handleDeleteServerSound(sound.id)}
                      disabled={deletingId === sound.id}
                      hitSlop={8}
                    >
                      {deletingId === sound.id ? (
                        <ActivityIndicator size="small" color="rgba(0,0,0,0.5)" />
                      ) : (
                        <Ionicons name="trash-outline" size={15} color="#b91c1c" />
                      )}
                    </Pressable>
                  )}
                </Pressable>
              );
            })}
          </>
        )}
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

      {isAdmin && !uploadOpen && (
        <Pressable style={styles.adminUploadButton} onPress={openUploadForm}>
          <Ionicons name="add-circle-outline" size={16} color={COLORS.textAccent} />
          <Text style={styles.adminUploadText}>Upload a ringtone for everyone</Text>
        </Pressable>
      )}

      {isAdmin && uploadOpen && (
        <View style={styles.uploadForm}>
          <TextInput
            style={styles.uploadInput}
            placeholder="Ringtone name"
            placeholderTextColor="rgba(0,0,0,0.4)"
            value={uploadLabel}
            onChangeText={setUploadLabel}
          />

          <Pressable style={styles.uploadFilePicker} onPress={handlePickForUpload} disabled={picking || uploading}>
            {picking ? (
              <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
            ) : uploadProgress !== null ? (
              <Text style={styles.uploadFilePickerText}>{Math.round(uploadProgress * 100)}%</Text>
            ) : (
              <Ionicons name="document-outline" size={16} color="rgba(0,0,0,0.6)" />
            )}
            <Text style={styles.uploadFilePickerText} numberOfLines={1}>
              {uploadAsset ? uploadAsset.name : 'Choose audio file'}
            </Text>
          </Pressable>

          <View style={styles.uploadFormActions}>
            <Pressable
              style={styles.uploadCancelButton}
              onPress={() => setUploadOpen(false)}
              disabled={uploading}
            >
              <Text style={styles.uploadCancelText}>Cancel</Text>
            </Pressable>
            <Pressable style={[styles.uploadSubmitButton, styles.uploadFlex]} onPress={handleSubmitUpload} disabled={uploading}>
              {uploading ? (
                <ActivityIndicator size="small" color="#1c1408" />
              ) : (
                <Text style={styles.uploadSubmitText}>Upload</Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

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
  sectionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.4)',
    marginTop: 6,
    marginBottom: 4,
  },
  serverLoading: {
    marginVertical: 8,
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
  adminUploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  adminUploadText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textAccent,
  },
  uploadForm: {
    marginTop: 4,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    gap: 8,
  },
  uploadInput: {
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 12,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  uploadFilePicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    borderStyle: 'dashed',
    paddingHorizontal: 12,
  },
  uploadFilePickerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: 'rgba(0,0,0,0.6)',
  },
  uploadFormActions: {
    flexDirection: 'row',
    gap: 8,
  },
  uploadFlex: {
    flex: 1,
  },
  uploadCancelButton: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  uploadCancelText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  uploadSubmitButton: {
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.textAccent,
  },
  uploadSubmitText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#1c1408',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
});
