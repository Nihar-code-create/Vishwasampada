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
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import CircularProgress from './CircularProgress';
import { COLORS, FONTS } from '../constants/theme';
import { BOOK_LANGUAGES } from '../constants/languages';
import { fetchVideoCategories, fetchVideoClips, presignAndUploadVideoFile, updateVideo } from '../lib/videos';

async function pickThumbnailAsset() {
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Upload needs an app update. Please try again after the app is updated.') };
  }
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a cover.') };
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

// Metadata edit (title/description/language/price/cover) plus, for a
// course, renaming its existing clips — the clip list's membership itself
// (adding/removing videos) isn't editable here, only re-uploading replaces
// that (see updateVideo in the Lambda).
export default function VideoEditDialog({ visible, video, onClose, onSaved }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('');
  const [languageOpen, setLanguageOpen] = useState(false);
  const [category, setCategory] = useState('');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [isFree, setIsFree] = useState(true);
  const [price, setPrice] = useState('');

  const [coverPreview, setCoverPreview] = useState(null);
  const [coverKey, setCoverKey] = useState(null);
  const [coverProgress, setCoverProgress] = useState(null);
  const [pickingCover, setPickingCover] = useState(false);

  const [clips, setClips] = useState([]);
  const [clipsLoading, setClipsLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchVideoCategories().then(({ categories: list }) => setCategories(list));
  }, []);

  useEffect(() => {
    if (visible && video) {
      setTitle(video.title ?? '');
      setDescription(video.description ?? '');
      setLanguage(video.language ?? '');
      setLanguageOpen(false);
      setCategory(video.category ?? '');
      setCategoryOpen(false);
      setIsFree(!!video.isFree);
      setPrice(video.price != null ? String(video.price) : '');
      setCoverPreview(video.coverUrl ?? null);
      setCoverKey(null);
      setCoverProgress(null);
      setClips([]);
      setError('');

      if (video.kind === 'course') {
        setClipsLoading(true);
        fetchVideoClips(video.id).then(({ clips: list, error: fetchError }) => {
          setClipsLoading(false);
          if (fetchError) {
            setError(fetchError.message || 'Could not load this course’s videos.');
            return;
          }
          setClips(list);
        });
      }
    }
  }, [visible, video]);

  if (!visible || !video) return null;

  const renameClip = (clipId, name) => {
    setClips((prev) => prev.map((c) => (c.id === clipId ? { ...c, title: name } : c)));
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

    setCoverPreview(asset.uri);
    setCoverKey(null);
    setCoverProgress(0);
    try {
      const key = await presignAndUploadVideoFile('cover', asset.uri, asset.mimeType, setCoverProgress);
      setCoverKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the cover.');
    } finally {
      setCoverProgress(null);
    }
  };

  const handleSave = async () => {
    setError('');
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Please enter a title.');
      return;
    }
    if (!language) {
      setError('Please choose the language.');
      return;
    }
    let priceValue = null;
    if (!isFree) {
      priceValue = Number(price);
      if (!Number.isFinite(priceValue) || priceValue <= 0) {
        setError('Enter a valid price, or mark it free.');
        return;
      }
    }
    if (coverProgress !== null) {
      setError('Please wait for the cover to finish uploading.');
      return;
    }
    if (video.kind === 'course' && clips.some((c) => !c.title.trim())) {
      setError('Every video needs a name.');
      return;
    }

    setSaving(true);
    const { video: updated, error: saveError } = await updateVideo(video.id, {
      title: trimmedTitle,
      description: description.trim(),
      language,
      category: category.trim(),
      isFree,
      price: priceValue,
      coverKey: coverKey ?? undefined,
      clips: video.kind === 'course' ? clips.map((c) => ({ id: c.id, title: c.title.trim() })) : undefined,
    });
    setSaving(false);

    if (saveError) {
      setError(saveError.message || 'Could not save changes.');
      return;
    }

    onSaved(updated);
    onClose();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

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
              <Text style={styles.title}>Edit Video</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <TextInput
                style={styles.input}
                placeholder="Title"
                placeholderTextColor="rgba(0,0,0,0.4)"
                value={title}
                onChangeText={setTitle}
                onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
              />

              <TextInput
                style={[styles.input, styles.multiline]}
                placeholder="Description"
                placeholderTextColor="rgba(0,0,0,0.4)"
                multiline
                value={description}
                onChangeText={setDescription}
                onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
              />

              <View style={styles.languageField}>
                <Pressable style={styles.input} onPress={() => setLanguageOpen((v) => !v)}>
                  <View style={styles.languageRow}>
                    <Text style={language ? styles.languageValue : styles.languagePlaceholder}>
                      {language || 'Language'}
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
                            setLanguage(lang);
                            setLanguageOpen(false);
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
                  value={category}
                  onChangeText={(text) => {
                    setCategory(text);
                    setCategoryOpen(true);
                  }}
                  onFocus={() => {
                    setLanguageOpen(false);
                    setCategoryOpen(true);
                  }}
                />
                {categoryOpen && categories.length > 0 && (
                  <View style={styles.suggestions}>
                    <ScrollView style={styles.languageList} keyboardShouldPersistTaps="handled">
                      {categories
                        .filter((c) => c.toLowerCase().includes(category.trim().toLowerCase()))
                        .map((c) => (
                          <Pressable
                            key={c}
                            style={styles.suggestionRow}
                            onPress={() => {
                              setCategory(c);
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
                    setIsFree(true);
                    setLanguageOpen(false);
                  }}
                >
                  <Text style={[styles.tabText, isFree && styles.tabTextActive]}>Free to watch</Text>
                </Pressable>
                <Pressable
                  style={styles.tab}
                  onPress={() => {
                    setIsFree(false);
                    setLanguageOpen(false);
                  }}
                >
                  <Text style={[styles.tabText, !isFree && styles.tabTextActive]}>Paid</Text>
                </Pressable>
              </View>

              {!isFree && (
                <TextInput
                  style={styles.input}
                  placeholder="Price (₹)"
                  placeholderTextColor="rgba(0,0,0,0.4)"
                  keyboardType="decimal-pad"
                  value={price}
                  onChangeText={setPrice}
                  onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
                />
              )}

              <Pressable style={styles.coverPicker} onPress={handlePickCover} disabled={pickingCover || coverProgress !== null}>
                <View style={styles.coverThumb}>
                  {coverPreview && <Image source={{ uri: coverPreview }} style={styles.coverThumbImage} />}
                  {(coverProgress !== null || pickingCover) && (
                    <View style={styles.coverThumbOverlay}>
                      {coverProgress !== null ? (
                        <CircularProgress progress={coverProgress} size={20} />
                      ) : (
                        <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
                      )}
                    </View>
                  )}
                </View>
                <Text style={styles.pickerText}>Tap to change cover</Text>
              </Pressable>

              {video.kind === 'course' && (
                <>
                  <Text style={styles.sectionLabel}>Videos in this course</Text>
                  {clipsLoading && <ActivityIndicator style={styles.clipsLoading} color={COLORS.textAccent} />}
                  {!clipsLoading &&
                    clips.map((clip, index) => (
                      <View key={clip.id} style={styles.clipRow}>
                        {clip.thumbnailUrl ? (
                          <Image source={{ uri: clip.thumbnailUrl }} style={styles.clipThumb} />
                        ) : (
                          <View style={styles.clipThumb} />
                        )}
                        <TextInput
                          style={styles.clipNameInput}
                          value={clip.title}
                          onChangeText={(text) => renameClip(clip.id, text)}
                          placeholder={`Part ${index + 1}`}
                          placeholderTextColor="rgba(0,0,0,0.4)"
                        />
                      </View>
                    ))}
                </>
              )}
            </ScrollView>

            <View style={styles.footer}>
              {!!error && <Text style={styles.error}>{error}</Text>}

              <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving}>
                <LinearGradient
                  colors={COLORS.indicator}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.saveFill}
                >
                  {saving ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.saveText}>Save Changes</Text>}
                </LinearGradient>
              </Pressable>
            </View>
          </GlassSurface>
        </KeyboardAvoidingView>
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
    maxWidth: 380,
    maxHeight: '85%',
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  scroll: {
    maxHeight: 420,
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
  pickerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
  },
  sectionLabel: {
    marginTop: 16,
    marginBottom: 8,
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
  },
  clipsLoading: {
    marginVertical: 10,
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
  clipThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  clipNameInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
    paddingVertical: 2,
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
  saveButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
