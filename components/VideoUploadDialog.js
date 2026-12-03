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
import CircularProgress from './CircularProgress';
import { COLORS, FONTS } from '../constants/theme';
import { BOOK_LANGUAGES } from '../constants/languages';
import { createVideo, fetchVideoCategories, presignAndUploadVideoFile } from '../lib/videos';

const EMPTY_FORM = {
  title: '',
  description: '',
  language: '',
  category: '',
  isFree: true,
  price: '',
};

const MODE_OPTIONS = [
  { value: 'single', label: 'Single Video' },
  { value: 'course', label: 'Course' },
];

async function pickVideoAssets({ multiple } = {}) {
  // Imported lazily, same reasoning as every other native-module picker in
  // this app: only present once the app has been rebuilt with it included.
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Video upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Media library permission is required to choose a video.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    allowsMultipleSelection: !!multiple,
    quality: 0.8,
  });
  if (result.canceled || !result.assets?.length) return { assets: [], error: null };
  return { assets: result.assets, error: null };
}

async function pickThumbnailAsset() {
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a thumbnail.') };
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 9],
    quality: 0.7,
  });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };
  const asset = result.assets[0];
  return { asset: { uri: asset.uri, mimeType: asset.mimeType || 'image/jpeg' }, error: null };
}

// Best-effort: grabs the video's first frame as a default thumbnail so the
// mod doesn't have to manually pick one for every clip in a course. Only
// works once expo-video-thumbnails' native module is actually built in —
// until then this quietly returns null and the mod fills thumbnails in by
// hand via the edit icon, same graceful-degradation pattern as elsewhere.
async function extractFirstFrame(videoUri) {
  try {
    const VideoThumbnails = await import('expo-video-thumbnails');
    const { uri } = await VideoThumbnails.getThumbnailAsync(videoUri, { time: 0, quality: 0.7 });
    return { uri, mimeType: 'image/jpeg' };
  } catch {
    return null;
  }
}

export default function VideoUploadDialog({ visible, onClose, onUploaded }) {
  const { height: windowHeight } = useWindowDimensions();
  const [mode, setMode] = useState(null);
  const [modeOpen, setModeOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    fetchVideoCategories().then(({ categories: list }) => setCategories(list));
  }, []);

  const [coverAsset, setCoverAsset] = useState(null);
  const [coverKey, setCoverKey] = useState(null);
  const [coverProgress, setCoverProgress] = useState(null);
  const [pickingCover, setPickingCover] = useState(false);

  const [videoAsset, setVideoAsset] = useState(null);
  const [videoKey, setVideoKey] = useState(null);
  const [videoProgress, setVideoProgress] = useState(null);
  const [pickingVideo, setPickingVideo] = useState(false);

  const [clips, setClips] = useState([]);
  const [pickingClips, setPickingClips] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  // Mirrors BookUploadDialog: unmount entirely rather than just hiding, so
  // a second Modal never sits alive underneath a visible one.
  if (!visible) return null;

  const reset = () => {
    setMode(null);
    setModeOpen(false);
    setForm(EMPTY_FORM);
    setLanguageOpen(false);
    setCategoryOpen(false);
    setCoverAsset(null);
    setCoverKey(null);
    setCoverProgress(null);
    setVideoAsset(null);
    setVideoKey(null);
    setVideoProgress(null);
    setClips([]);
    setError('');
  };

  const requestClose = () => {
    if (loading) return;
    setConfirmExitOpen(true);
  };

  const confirmExit = () => {
    setConfirmExitOpen(false);
    reset();
    onClose();
  };

  const update = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const selectMode = (value) => {
    if (value === mode) {
      setModeOpen(false);
      return;
    }
    // Switching modes discards whatever was picked for the other one —
    // there's no sensible way to carry a single video into a course's clip
    // list or vice versa.
    setMode(value);
    setModeOpen(false);
    setVideoAsset(null);
    setVideoKey(null);
    setVideoProgress(null);
    setClips([]);
  };

  const handlePickCover = async () => {
    setError('');
    setPickingCover(true);
    const { asset, error: pickError } = await pickThumbnailAsset();
    setPickingCover(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    setCoverAsset(asset);
    setCoverKey(null);
    setCoverProgress(0);
    try {
      const key = await presignAndUploadVideoFile('cover', asset.uri, asset.mimeType, setCoverProgress);
      setCoverKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the cover.');
      setCoverAsset(null);
    } finally {
      setCoverProgress(null);
    }
  };

  const handlePickSingleVideo = async () => {
    setError('');
    setPickingVideo(true);
    const { assets, error: pickError } = await pickVideoAssets({ multiple: false });
    setPickingVideo(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    const asset = assets?.[0];
    if (!asset) return;

    setVideoAsset(asset);
    setVideoKey(null);
    setVideoProgress(0);
    try {
      const key = await presignAndUploadVideoFile('clip', asset.uri, asset.mimeType || 'video/mp4', setVideoProgress);
      setVideoKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the video.');
      setVideoAsset(null);
    } finally {
      setVideoProgress(null);
    }
  };

  const updateClip = (localId, patch) => {
    setClips((prev) => prev.map((c) => (c.localId === localId ? { ...c, ...patch } : c)));
  };

  const uploadCourseClip = async (clip) => {
    try {
      const key = await presignAndUploadVideoFile('clip', clip.uri, clip.mimeType, (p) =>
        updateClip(clip.localId, { progress: p })
      );
      updateClip(clip.localId, { key, progress: null });
    } catch (uploadError) {
      updateClip(clip.localId, { progress: null, failed: true });
      setError(uploadError.message || 'Could not upload a video — remove it and try again.');
      return;
    }

    const frame = await extractFirstFrame(clip.uri);
    if (!frame) return;

    updateClip(clip.localId, { thumbUri: frame.uri, thumbProgress: 0 });
    try {
      const thumbKey = await presignAndUploadVideoFile('thumbnail', frame.uri, frame.mimeType, (p) =>
        updateClip(clip.localId, { thumbProgress: p })
      );
      updateClip(clip.localId, { thumbKey, thumbProgress: null });
    } catch {
      // Auto-thumbnail upload failing isn't fatal — the mod can still set
      // one by hand via the edit icon.
      updateClip(clip.localId, { thumbUri: null, thumbProgress: null });
    }
  };

  const handlePickCourseVideos = async () => {
    setError('');
    setPickingClips(true);
    const { assets, error: pickError } = await pickVideoAssets({ multiple: true });
    setPickingClips(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!assets?.length) return;

    const startIndex = clips.length;
    const newClips = assets.map((asset, i) => ({
      localId: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      name: asset.fileName?.replace(/\.[^.]+$/, '') || `Part ${startIndex + i + 1}`,
      uri: asset.uri,
      mimeType: asset.mimeType || 'video/mp4',
      key: null,
      progress: 0,
      failed: false,
      thumbUri: null,
      thumbKey: null,
      thumbProgress: null,
    }));

    setClips((prev) => [...prev, ...newClips]);
    newClips.forEach((clip) => uploadCourseClip(clip));
  };

  const handleEditClipThumbnail = async (localId) => {
    setError('');
    const { asset, error: pickError } = await pickThumbnailAsset();
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    updateClip(localId, { thumbUri: asset.uri, thumbKey: null, thumbProgress: 0 });
    try {
      const key = await presignAndUploadVideoFile('thumbnail', asset.uri, asset.mimeType, (p) =>
        updateClip(localId, { thumbProgress: p })
      );
      updateClip(localId, { thumbKey: key, thumbProgress: null });
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the thumbnail.');
      updateClip(localId, { thumbProgress: null });
    }
  };

  const handleDeleteClip = (localId) => {
    setClips((prev) => prev.filter((c) => c.localId !== localId));
  };

  const handleSubmit = async () => {
    setError('');

    if (!mode) {
      setError('Choose Single Video or Course first.');
      return;
    }
    const title = form.title.trim();
    if (!title) {
      setError('Please enter a title.');
      return;
    }
    if (!form.language) {
      setError('Please choose the language.');
      return;
    }
    let price = null;
    if (!form.isFree) {
      price = Number(form.price);
      if (!Number.isFinite(price) || price <= 0) {
        setError('Enter a valid price, or mark it free.');
        return;
      }
    }
    if (coverProgress !== null) {
      setError('Please wait for the cover to finish uploading.');
      return;
    }
    if (!coverKey) {
      setError('Please choose a cover image.');
      return;
    }

    let payloadClips;
    if (mode === 'single') {
      if (videoProgress !== null) {
        setError('Please wait for the video to finish uploading.');
        return;
      }
      if (!videoKey) {
        setError('Please choose a video.');
        return;
      }
      // The single-video case has just one thumbnail — the cover doubles as
      // the clip's own thumbnail too.
      payloadClips = [{ title, s3Key: videoKey, thumbnailKey: coverKey }];
    } else {
      if (clips.length === 0) {
        setError('Please add at least one video.');
        return;
      }
      const stillUploading = clips.some((c) => c.progress !== null || c.thumbProgress !== null);
      if (stillUploading) {
        setError('Please wait for every video and thumbnail to finish uploading.');
        return;
      }
      const missing = clips.find((c) => !c.key || !c.thumbKey);
      if (missing) {
        setError('Every video needs to finish uploading and have a thumbnail — use the edit icon to add one.');
        return;
      }
      payloadClips = clips.map((c) => ({ title: c.name.trim() || 'Untitled', s3Key: c.key, thumbnailKey: c.thumbKey }));
    }

    setLoading(true);
    const { video, error: uploadError } = await createVideo({
      title,
      description: form.description.trim(),
      language: form.language,
      category: form.category.trim(),
      isFree: form.isFree,
      price,
      kind: mode,
      coverKey,
      clips: payloadClips,
    });
    setLoading(false);

    if (uploadError) {
      setError(uploadError.message || 'Could not upload.');
      return;
    }

    onUploaded(video);
    reset();
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={requestClose}>
      <Pressable style={styles.backdrop} onPress={requestClose} />

      <KeyboardAvoidingView
        style={styles.centerWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents="box-none"
      >
        <GlassSurface
          radius={24}
          intensity={100}
          overlayOpacity={1}
          style={styles.card}
          contentStyle={styles.cardContent}
        >
          <View style={styles.header}>
            <Text style={styles.title}>Upload Videos</Text>
            <Pressable onPress={requestClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.6) }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.modeField}>
              <Pressable
                style={styles.input}
                onPress={() => {
                  setModeOpen((v) => !v);
                  setLanguageOpen(false);
                  setCategoryOpen(false);
                }}
              >
                <View style={styles.languageRow}>
                  <Text style={mode ? styles.languageValue : styles.languagePlaceholder}>
                    {mode ? MODE_OPTIONS.find((m) => m.value === mode)?.label : 'Choose type…'}
                  </Text>
                  <Ionicons name={modeOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
                </View>
              </Pressable>
              {modeOpen && (
                <View style={styles.suggestions}>
                  {MODE_OPTIONS.map((opt) => (
                    <Pressable key={opt.value} style={styles.suggestionRow} onPress={() => selectMode(opt.value)}>
                      <Text style={styles.suggestionText}>{opt.label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {!!mode && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Title"
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  value={form.title}
                  onChangeText={update('title')}
                  onFocus={() => {
                    setLanguageOpen(false);
                  setCategoryOpen(false);
                    setModeOpen(false);
                  }}
                />

                <TextInput
                  style={[styles.input, styles.multiline]}
                  placeholder="Description"
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  multiline
                  value={form.description}
                  onChangeText={update('description')}
                  onFocus={() => {
                    setLanguageOpen(false);
                  setCategoryOpen(false);
                    setModeOpen(false);
                  }}
                />

                <View style={styles.languageField}>
                  <Pressable
                    style={styles.input}
                    onPress={() => {
                      setLanguageOpen((v) => !v);
                      setModeOpen(false);
                      setCategoryOpen(false);
                    }}
                  >
                    <View style={styles.languageRow}>
                      <Text style={form.language ? styles.languageValue : styles.languagePlaceholder}>
                        {form.language || 'Language'}
                      </Text>
                      <Ionicons name={languageOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(0,0,0,0.5)" />
                    </View>
                  </Pressable>
                  {languageOpen && (
                    <View style={styles.suggestions}>
                      <ScrollView style={styles.languageList} keyboardShouldPersistTaps="handled">
                        {BOOK_LANGUAGES.map((lang) => (
                          <Pressable
                            key={lang}
                            style={styles.suggestionRow}
                            onPress={() => {
                              update('language')(lang);
                              setLanguageOpen(false);
                  setCategoryOpen(false);
                            }}
                          >
                            <Text style={styles.suggestionText}>{lang}</Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    </View>
                  )}
                </View>

                <View style={styles.languageField}>
                  <TextInput
                    style={styles.input}
                    placeholder="Category (e.g. Educational, Motivational, Story)"
                    placeholderTextColor="rgba(0,0,0,0.4)"
                    value={form.category}
                    onChangeText={(text) => {
                      update('category')(text);
                      setCategoryOpen(true);
                    }}
                    onFocus={() => {
                      setLanguageOpen(false);
                  setCategoryOpen(false);
                      setModeOpen(false);
                      setCategoryOpen(true);
                    }}
                  />
                  {categoryOpen && categories.length > 0 && (
                    <View style={styles.suggestions}>
                      <ScrollView style={styles.languageList} keyboardShouldPersistTaps="handled">
                        {categories
                          .filter((c) => c.toLowerCase().includes(form.category.trim().toLowerCase()))
                          .map((c) => (
                            <Pressable
                              key={c}
                              style={styles.suggestionRow}
                              onPress={() => {
                                update('category')(c);
                                setCategoryOpen(false);
                              }}
                            >
                              <Text style={styles.suggestionText}>{c}</Text>
                            </Pressable>
                          ))}
                      </ScrollView>
                    </View>
                  )}
                </View>

                <View style={styles.tabs}>
                  <Pressable
                    style={styles.tab}
                    onPress={() => {
                      setForm((f) => ({ ...f, isFree: true }));
                      setLanguageOpen(false);
                  setCategoryOpen(false);
                      setModeOpen(false);
                    }}
                  >
                    <Text style={[styles.tabText, form.isFree && styles.tabTextActive]}>Free to watch</Text>
                  </Pressable>
                  <Pressable
                    style={styles.tab}
                    onPress={() => {
                      setForm((f) => ({ ...f, isFree: false }));
                      setLanguageOpen(false);
                  setCategoryOpen(false);
                      setModeOpen(false);
                    }}
                  >
                    <Text style={[styles.tabText, !form.isFree && styles.tabTextActive]}>Paid</Text>
                  </Pressable>
                </View>

                {!form.isFree && (
                  <TextInput
                    style={styles.input}
                    placeholder="Price (₹)"
                    placeholderTextColor="rgba(0,0,0,0.4)"
                    keyboardType="decimal-pad"
                    value={form.price}
                    onChangeText={update('price')}
                    onFocus={() => {
                      setLanguageOpen(false);
                  setCategoryOpen(false);
                      setModeOpen(false);
                    }}
                  />
                )}

                <Pressable style={styles.coverPicker} onPress={handlePickCover} disabled={pickingCover || coverProgress !== null}>
                  <View style={styles.coverThumb}>
                    {coverAsset && <Image source={{ uri: coverAsset.uri }} style={styles.coverThumbImage} />}
                    {(coverProgress !== null || pickingCover || !coverAsset) && (
                      <View style={styles.coverThumbOverlay}>
                        {coverProgress !== null ? (
                          <CircularProgress progress={coverProgress} size={20} />
                        ) : pickingCover ? (
                          <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
                        ) : (
                          <Ionicons name="image-outline" size={18} color="rgba(0,0,0,0.6)" />
                        )}
                      </View>
                    )}
                    {coverAsset && coverKey && coverProgress === null && !pickingCover && (
                      <View style={styles.coverThumbBadge}>
                        <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
                      </View>
                    )}
                  </View>
                  <Text style={styles.pickerText} numberOfLines={1}>
                    {coverAsset ? 'Cover selected — tap to change' : 'Choose cover (16:9)'}
                  </Text>
                </Pressable>

                {mode === 'single' ? (
                  <Pressable
                    style={styles.videoPicker}
                    onPress={handlePickSingleVideo}
                    disabled={pickingVideo || videoProgress !== null}
                  >
                    {videoProgress !== null ? (
                      <CircularProgress progress={videoProgress} size={20} />
                    ) : pickingVideo ? (
                      <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
                    ) : videoKey ? (
                      <Ionicons name="checkmark-circle" size={20} color="#16a34a" />
                    ) : (
                      <Ionicons name="videocam-outline" size={18} color="rgba(0,0,0,0.6)" />
                    )}
                    <Text style={styles.pickerText} numberOfLines={1}>
                      {videoAsset ? videoAsset.fileName || 'Video selected' : 'Choose video'}
                    </Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable style={styles.videoPicker} onPress={handlePickCourseVideos} disabled={pickingClips}>
                      {pickingClips ? (
                        <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
                      ) : (
                        <Ionicons name="cloud-upload-outline" size={18} color="rgba(0,0,0,0.6)" />
                      )}
                      <Text style={styles.pickerText}>
                        {clips.length > 0 ? `Add more videos (${clips.length} added)` : 'Choose videos'}
                      </Text>
                    </Pressable>

                    {clips.map((clip, index) => (
                      <View key={clip.localId} style={styles.clipRow}>
                        <Pressable
                          style={styles.clipThumbWrap}
                          onPress={() => handleEditClipThumbnail(clip.localId)}
                          disabled={clip.thumbProgress !== null}
                        >
                          {clip.thumbUri ? (
                            <Image source={{ uri: clip.thumbUri }} style={styles.clipThumbImage} />
                          ) : (
                            <View style={styles.clipThumbPlaceholder}>
                              <Ionicons name="film-outline" size={16} color="rgba(0,0,0,0.4)" />
                            </View>
                          )}
                          {clip.thumbProgress !== null ? (
                            <View style={styles.clipThumbOverlay}>
                              <CircularProgress progress={clip.thumbProgress} size={16} />
                            </View>
                          ) : (
                            <View style={styles.clipEditBadge}>
                              <Ionicons name="pencil" size={10} color="#ffffff" />
                            </View>
                          )}
                        </Pressable>

                        <View style={styles.clipInfo}>
                          <TextInput
                            style={styles.clipNameInput}
                            value={clip.name}
                            onChangeText={(text) => updateClip(clip.localId, { name: text })}
                            placeholder={`Part ${index + 1}`}
                            placeholderTextColor="rgba(0,0,0,0.4)"
                          />
                          <Text style={styles.clipStatus}>
                            {clip.failed
                              ? 'Upload failed'
                              : clip.progress !== null
                              ? `Uploading ${Math.round(clip.progress * 100)}%`
                              : clip.key
                              ? 'Uploaded'
                              : 'Waiting…'}
                          </Text>
                        </View>

                        <Pressable
                          style={styles.clipDeleteButton}
                          onPress={() => handleDeleteClip(clip.localId)}
                          hitSlop={8}
                        >
                          <Ionicons name="trash-outline" size={16} color="#b91c1c" />
                        </Pressable>
                      </View>
                    ))}
                  </>
                )}
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.submitButton} onPress={handleSubmit} disabled={loading}>
              <LinearGradient
                colors={COLORS.indicator}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.submitFill}
              >
                {loading ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.submitText}>Upload</Text>}
              </LinearGradient>
            </Pressable>
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmExitOpen}
        title="Discard this upload?"
        message="Your entered details and any uploaded files will be lost."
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
  input: {
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  modeField: {
    marginBottom: 10,
  },
  languageField: {
    marginBottom: 10,
  },
  languageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  languageValue: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  languagePlaceholder: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: 'rgba(0,0,0,0.4)',
  },
  suggestions: {
    marginTop: 4,
    marginBottom: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.92)',
    overflow: 'hidden',
  },
  languageList: {
    maxHeight: 180,
  },
  suggestionRow: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  suggestionText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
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
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
  },
  tabTextActive: {
    color: COLORS.textPrimary,
  },
  coverPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    borderStyle: 'dashed',
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  coverThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  coverThumbImage: {
    ...StyleSheet.absoluteFillObject,
  },
  coverThumbOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverThumbBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#ffffff',
    borderRadius: 8,
  },
  videoPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.15)',
    borderStyle: 'dashed',
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  pickerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
  },
  clipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    marginBottom: 8,
  },
  clipThumbWrap: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  clipThumbImage: {
    ...StyleSheet.absoluteFillObject,
  },
  clipThumbPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipThumbOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipEditBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipInfo: {
    flex: 1,
    gap: 2,
  },
  clipNameInput: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
    paddingVertical: 2,
  },
  clipStatus: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
  },
  clipDeleteButton: {
    padding: 6,
  },
  footer: {
    paddingTop: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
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
