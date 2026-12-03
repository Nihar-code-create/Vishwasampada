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
import { createBook, fetchBookCategories, presignAndUploadFile } from '../lib/books';

const EMPTY_FORM = {
  title: '',
  description: '',
  language: '',
  category: '',
  isFree: true,
  price: '',
  downloadPrice: '',
};

async function pickPdf() {
  // Imported lazily, same reasoning as the image pickers elsewhere: this
  // native module only exists once the app has been rebuilt with it
  // included, and a top-level import would crash older builds.
  let DocumentPicker;
  try {
    DocumentPicker = await import('expo-document-picker');
  } catch {
    return { error: new Error('Book upload needs an app update. Please try again after the app is updated.') };
  }

  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };

  const picked = result.assets[0];
  // No size cap — mods upload straight to S3 via a presigned PUT
  // (presignAndUploadFile), which never passes through Lambda, so there's
  // no payload-size ceiling to enforce here either.
  return { asset: { uri: picked.uri, name: picked.name, size: picked.size }, error: null };
}

async function pickCover() {
  // Imported lazily, same reasoning as above.
  let ImagePicker;
  try {
    ImagePicker = await import('expo-image-picker');
  } catch {
    return { error: new Error('Book upload needs an app update. Please try again after the app is updated.') };
  }

  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { error: new Error('Photo library permission is required to choose a cover.') };
  }
  // allowsEditing + a locked aspect forces the crop tool to only ever hand
  // back a square image — that's how the 1:1-only requirement is enforced.
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (result.canceled || !result.assets?.[0]) return { asset: null, error: null };
  const asset = result.assets[0];
  return { asset: { uri: asset.uri, mimeType: asset.mimeType || 'image/jpeg' }, error: null };
}

export default function BookUploadDialog({ visible, onClose, onUploaded }) {
  const { height: windowHeight } = useWindowDimensions();
  const [form, setForm] = useState(EMPTY_FORM);
  const [categories, setCategories] = useState([]);
  const [categoryOpen, setCategoryOpen] = useState(false);

  useEffect(() => {
    fetchBookCategories().then(({ categories: list }) => setCategories(list));
  }, []);

  const [pdfAsset, setPdfAsset] = useState(null);
  const [pdfKey, setPdfKey] = useState(null);
  const [pdfProgress, setPdfProgress] = useState(null); // 0..1 while uploading, null otherwise
  const [pickingPdf, setPickingPdf] = useState(false);

  const [coverAsset, setCoverAsset] = useState(null);
  const [coverKey, setCoverKey] = useState(null);
  const [coverProgress, setCoverProgress] = useState(null);
  const [pickingCover, setPickingCover] = useState(false);

  const [languageOpen, setLanguageOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmExitOpen, setConfirmExitOpen] = useState(false);

  // Mirrors AuthModal: unmount entirely rather than just hiding, so a second
  // Modal never sits alive underneath a visible one.
  if (!visible) return null;

  const reset = () => {
    setForm(EMPTY_FORM);
    setPdfAsset(null);
    setPdfKey(null);
    setPdfProgress(null);
    setCoverAsset(null);
    setCoverKey(null);
    setCoverProgress(null);
    setLanguageOpen(false);
    setCategoryOpen(false);
    setError('');
  };

  // Any attempt to leave — backdrop tap, the X button, or the Android back
  // button — asks for confirmation instead of closing immediately, so a
  // half-filled form or an in-flight upload isn't lost to a stray tap.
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

  const handlePickPdf = async () => {
    setError('');
    setPickingPdf(true);
    const { asset, error: pickError } = await pickPdf();
    setPickingPdf(false);
    if (pickError) {
      setError(pickError.message);
      return;
    }
    if (!asset) return;

    setPdfAsset(asset);
    setPdfKey(null);
    setPdfProgress(0);
    try {
      const key = await presignAndUploadFile('pdf', asset.uri, 'application/pdf', setPdfProgress);
      setPdfKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the PDF.');
      setPdfAsset(null);
    } finally {
      setPdfProgress(null);
    }
  };

  const handlePickCover = async () => {
    setError('');
    setPickingCover(true);
    const { asset, error: pickError } = await pickCover();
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
      const key = await presignAndUploadFile('cover', asset.uri, asset.mimeType || 'image/jpeg', setCoverProgress);
      setCoverKey(key);
    } catch (uploadError) {
      setError(uploadError.message || 'Could not upload the cover.');
      setCoverAsset(null);
    } finally {
      setCoverProgress(null);
    }
  };

  const handleSubmit = async () => {
    setError('');

    const title = form.title.trim();
    if (!title) {
      setError('Please enter a title.');
      return;
    }
    if (!form.language) {
      setError('Please choose the book language.');
      return;
    }
    let price = null;
    if (!form.isFree) {
      price = Number(form.price);
      if (!Number.isFinite(price) || price <= 0) {
        setError('Enter a valid price, or mark the book free.');
        return;
      }
    }
    let downloadPrice = null;
    if (form.downloadPrice.trim()) {
      downloadPrice = Number(form.downloadPrice);
      if (!Number.isFinite(downloadPrice) || downloadPrice <= 0) {
        setError('Enter a valid download price, or leave it blank.');
        return;
      }
    }
    if (pdfProgress !== null || coverProgress !== null) {
      setError('Please wait for the upload to finish.');
      return;
    }
    if (!pdfKey) {
      setError('Please choose a PDF file.');
      return;
    }
    if (!coverKey) {
      setError('Please choose a cover image.');
      return;
    }

    setLoading(true);
    const { book, error: uploadError } = await createBook({
      title,
      description: form.description.trim(),
      language: form.language,
      category: form.category.trim(),
      isFree: form.isFree,
      price,
      downloadPrice,
      s3Key: pdfKey,
      coverKey,
    });
    setLoading(false);

    if (uploadError) {
      setError(uploadError.message || 'Could not upload the book.');
      return;
    }

    onUploaded(book);
    reset();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={requestClose}>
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
            <Text style={styles.title}>Upload a Book</Text>
            <Pressable onPress={requestClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.55) }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <TextInput
              style={styles.input}
              placeholder="Title"
              placeholderTextColor="rgba(0,0,0,0.4)"
              value={form.title}
              onChangeText={update('title')}
              onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
            />

            <TextInput
              style={[styles.input, styles.multiline]}
              placeholder="Description"
              placeholderTextColor="rgba(0,0,0,0.4)"
              multiline
              value={form.description}
              onChangeText={update('description')}
              onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
            />

            <View style={styles.languageField}>
              <Pressable style={styles.input} onPress={() => setLanguageOpen((v) => !v)}>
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
                }}
              >
                <Text style={[styles.tabText, form.isFree && styles.tabTextActive]}>Free to read</Text>
              </Pressable>
              <Pressable
                style={styles.tab}
                onPress={() => {
                  setForm((f) => ({ ...f, isFree: false }));
                  setLanguageOpen(false);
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
                onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
              />
            )}

            <TextInput
              style={styles.input}
              placeholder="Download price (₹) — leave blank to not allow downloads"
              placeholderTextColor="rgba(0,0,0,0.4)"
              keyboardType="decimal-pad"
              value={form.downloadPrice}
              onChangeText={update('downloadPrice')}
              onFocus={() => { setLanguageOpen(false); setCategoryOpen(false); }}
            />

            <Pressable style={styles.pdfPicker} onPress={handlePickPdf} disabled={pickingPdf || pdfProgress !== null}>
              {pdfProgress !== null ? (
                <CircularProgress progress={pdfProgress} size={20} />
              ) : pickingPdf ? (
                <ActivityIndicator size="small" color="rgba(0,0,0,0.6)" />
              ) : pdfKey ? (
                <Ionicons name="checkmark-circle" size={20} color="#16a34a" />
              ) : (
                <Ionicons name="document-outline" size={18} color="rgba(0,0,0,0.6)" />
              )}
              <Text style={styles.pdfPickerText} numberOfLines={1}>
                {pdfAsset ? pdfAsset.name : 'Choose PDF'}
              </Text>
            </Pressable>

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
              <Text style={styles.pdfPickerText} numberOfLines={1}>
                {coverAsset ? 'Cover selected — tap to change' : 'Choose cover (1:1 ratio)'}
              </Text>
            </Pressable>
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
                {loading ? (
                  <ActivityIndicator color="#1c1408" />
                ) : (
                  <Text style={styles.submitText}>Upload</Text>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </GlassSurface>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmExitOpen}
        title="Discard this book?"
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
  pdfPicker: {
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
  pdfPickerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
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
    marginBottom: 4,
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
