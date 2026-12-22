import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import Avatar from './Avatar';
import { COLORS, FONTS } from '../constants/theme';
import { fetchAdminUsers } from '../lib/adminUsers';
import { sendCareerPlannerGift } from '../lib/careerPlanner';
import { fetchBooks } from '../lib/books';
import { fetchVideos } from '../lib/videos';
import { sendContentGift } from '../lib/contentGifts';

// What's being gifted — career planner credits (the original gift flow,
// unchanged) or a specific book/video, searched by title below.
const GIFT_TYPES = [
  { key: 'career_planner', label: 'Career Planner Credits' },
  { key: 'book', label: 'Book' },
  { key: 'video', label: 'Video' },
];

export default function GiftUsersDialog({ visible, onClose }) {
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);

  const [giftType, setGiftType] = useState(GIFT_TYPES[0]);
  const [giftTypeOpen, setGiftTypeOpen] = useState(false);
  const [quantity, setQuantity] = useState('');

  // Book/video gift state — content is searched by title the same way a
  // user is searched by name/email above.
  const [books, setBooks] = useState([]);
  const [videos, setVideos] = useState([]);
  const [loadingContent, setLoadingContent] = useState(true);
  const [contentSearch, setContentSearch] = useState('');
  const [selectedContent, setSelectedContent] = useState(null);
  // Only meaningful for a book that also offers a paid download — a video
  // (and a book with no download price at all) only ever gifts 'read'.
  const [accessKind, setAccessKind] = useState('read');
  const [giftMode, setGiftMode] = useState('free');
  const [discountPrice, setDiscountPrice] = useState('');

  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSelectedUser(null);
    setSearch('');
    setQuantity('');
    setSelectedContent(null);
    setContentSearch('');
    setAccessKind('read');
    setGiftMode('free');
    setDiscountPrice('');
    setError('');
    setSuccess('');

    setLoadingUsers(true);
    fetchAdminUsers().then(({ users: list, error: loadError }) => {
      setUsers(list);
      setError(loadError ? loadError.message || 'Could not load users.' : '');
      setLoadingUsers(false);
    });

    setLoadingContent(true);
    Promise.all([fetchBooks(), fetchVideos()]).then(([booksResult, videosResult]) => {
      setBooks(booksResult.books);
      setVideos(videosResult.videos);
      setLoadingContent(false);
    });
  }, [visible]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return users
      .filter((u) => (u.full_name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
      .slice(0, 6);
  }, [users, search]);

  const contentList = giftType.key === 'video' ? videos : books;
  const filteredContent = useMemo(() => {
    const q = contentSearch.trim().toLowerCase();
    if (!q) return [];
    return contentList.filter((c) => (c.title || '').toLowerCase().includes(q)).slice(0, 6);
  }, [contentList, contentSearch]);

  // A book's download price is independent of its read price — resets
  // back to 'read' whenever the picked content changes so a leftover
  // 'download' choice from a previous book never silently carries over.
  const canGiftDownload = giftType.key === 'book' && selectedContent?.downloadPrice != null;
  const originalPrice =
    selectedContent == null ? null : accessKind === 'download' ? selectedContent.downloadPrice : selectedContent.price;

  if (!visible) return null;

  const resetContentFields = () => {
    setSelectedContent(null);
    setContentSearch('');
    setAccessKind('read');
    setGiftMode('free');
    setDiscountPrice('');
  };

  const handleSend = async () => {
    setError('');
    setSuccess('');
    if (!selectedUser) {
      setError('Pick a user to gift.');
      return;
    }

    if (giftType.key === 'career_planner') {
      const qty = Number(quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        setError('Enter a positive number of credits.');
        return;
      }
      setSending(true);
      const { error: sendError } = await sendCareerPlannerGift({ userId: selectedUser.id, credits: qty });
      setSending(false);
      if (sendError) {
        setError(sendError.message || 'Could not send the gift.');
        return;
      }
      setSuccess(`Gifted ${qty} ${qty === 1 ? 'credit' : 'credits'} to ${selectedUser.full_name || selectedUser.email}.`);
      setSelectedUser(null);
      setSearch('');
      setQuantity('');
      return;
    }

    if (!selectedContent) {
      setError(`Pick a ${giftType.key} to gift.`);
      return;
    }

    let price;
    if (giftMode === 'discount') {
      price = Number(discountPrice);
      if (!Number.isFinite(price) || price <= 0) {
        setError('Enter a valid discounted price.');
        return;
      }
      if (originalPrice != null && price >= Number(originalPrice)) {
        setError('The discounted price must be lower than the current price.');
        return;
      }
    }

    setSending(true);
    const { error: sendError } = await sendContentGift({
      contentType: giftType.key,
      contentId: selectedContent.id,
      userId: selectedUser.id,
      accessKind,
      free: giftMode === 'free',
      price,
    });
    setSending(false);
    if (sendError) {
      setError(sendError.message || 'Could not send the gift.');
      return;
    }

    const who = selectedUser.full_name || selectedUser.email;
    const what = `${selectedContent.title}${accessKind === 'download' ? ' (download)' : ''}`;
    setSuccess(
      giftMode === 'free' ? `Gave ${who} free access to "${what}".` : `Gave ${who} "${what}" at ₹${price} (was ₹${originalPrice}).`
    );
    setSelectedUser(null);
    setSearch('');
    resetContentFields();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Gift users</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>User</Text>
            {selectedUser ? (
              <View style={styles.selectedRow}>
                <Avatar pfpNumber={selectedUser.pfp_number} pfpUrl={selectedUser.pfp_url} size={32} />
                <Text style={styles.selectedText}>{selectedUser.full_name || selectedUser.email}</Text>
                <Pressable onPress={() => setSelectedUser(null)} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.4)" />
                </Pressable>
              </View>
            ) : (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Search users..."
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={search}
                  onChangeText={setSearch}
                  autoCapitalize="none"
                />
                {loadingUsers && <ActivityIndicator style={{ marginVertical: 8 }} />}
                {!loadingUsers && filteredUsers.length > 0 && (
                  <View style={styles.suggestions}>
                    {filteredUsers.map((u) => (
                      <Pressable key={u.id} style={styles.suggestionRow} onPress={() => setSelectedUser(u)}>
                        <Avatar pfpNumber={u.pfp_number} pfpUrl={u.pfp_url} size={28} />
                        <Text style={styles.suggestionText}>{u.full_name || u.email}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            )}

            <Text style={styles.label}>Gift</Text>
            <Pressable style={styles.input} onPress={() => setGiftTypeOpen((o) => !o)}>
              <View style={styles.rowBetween}>
                <Text style={styles.rowText}>{giftType.label}</Text>
                <Ionicons name={giftTypeOpen ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(255,255,255,0.5)" />
              </View>
            </Pressable>
            {giftTypeOpen && (
              <View style={styles.suggestions}>
                {GIFT_TYPES.map((t) => (
                  <Pressable
                    key={t.key}
                    style={styles.suggestionRow}
                    onPress={() => {
                      setGiftType(t);
                      setGiftTypeOpen(false);
                      resetContentFields();
                    }}
                  >
                    <Text style={styles.suggestionText}>{t.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {giftType.key === 'career_planner' ? (
              <>
                <Text style={styles.label}>Credits to gift</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 250"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  keyboardType="number-pad"
                  value={quantity}
                  onChangeText={setQuantity}
                />
              </>
            ) : (
              <>
                <Text style={styles.label}>{giftType.key === 'book' ? 'Book' : 'Video'}</Text>
                {selectedContent ? (
                  <View style={styles.selectedRow}>
                    <Text style={styles.selectedText} numberOfLines={1}>
                      {selectedContent.title}
                    </Text>
                    <Pressable onPress={resetContentFields} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.4)" />
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <TextInput
                      style={styles.input}
                      placeholder={`Search ${giftType.key}s...`}
                      placeholderTextColor="rgba(255,255,255,0.4)"
                      value={contentSearch}
                      onChangeText={setContentSearch}
                    />
                    {loadingContent && <ActivityIndicator style={{ marginVertical: 8 }} />}
                    {!loadingContent && filteredContent.length > 0 && (
                      <View style={styles.suggestions}>
                        {filteredContent.map((c) => (
                          <Pressable
                            key={c.id}
                            style={styles.suggestionRow}
                            onPress={() => {
                              setSelectedContent(c);
                              setContentSearch('');
                              setAccessKind('read');
                            }}
                          >
                            <Text style={styles.suggestionText} numberOfLines={1}>
                              {c.title} {c.isFree ? '(Free)' : `(₹${c.price})`}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                  </>
                )}

                {selectedContent && canGiftDownload && (
                  <>
                    <Text style={styles.label}>Access</Text>
                    <View style={styles.segmentRow}>
                      {[
                        { key: 'read', label: 'Read' },
                        { key: 'download', label: 'Download' },
                      ].map((opt) => (
                        <Pressable
                          key={opt.key}
                          style={[styles.segmentButton, accessKind === opt.key && styles.segmentButtonActive]}
                          onPress={() => setAccessKind(opt.key)}
                        >
                          <Text style={[styles.segmentText, accessKind === opt.key && styles.segmentTextActive]}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                )}

                {selectedContent && (
                  <>
                    <Text style={styles.label}>Price</Text>
                    <View style={styles.segmentRow}>
                      {[
                        { key: 'free', label: 'Free' },
                        { key: 'discount', label: 'Discount' },
                      ].map((opt) => (
                        <Pressable
                          key={opt.key}
                          style={[styles.segmentButton, giftMode === opt.key && styles.segmentButtonActive]}
                          onPress={() => setGiftMode(opt.key)}
                        >
                          <Text style={[styles.segmentText, giftMode === opt.key && styles.segmentTextActive]}>
                            {opt.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>

                    {giftMode === 'discount' && (
                      <>
                        <TextInput
                          style={styles.input}
                          placeholder={originalPrice == null ? 'New price' : `Less than ₹${originalPrice}`}
                          placeholderTextColor="rgba(255,255,255,0.4)"
                          keyboardType="decimal-pad"
                          value={discountPrice}
                          onChangeText={setDiscountPrice}
                        />
                        {originalPrice != null && !!discountPrice && (
                          <Text style={styles.pricePreview}>
                            <Text style={styles.priceStrike}>₹{originalPrice}</Text> → ₹{discountPrice}
                          </Text>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            )}

            {!!error && <Text style={styles.error}>{error}</Text>}
            {!error && !!success && <Text style={styles.success}>{success}</Text>}

            <Pressable style={styles.sendButton} onPress={handleSend} disabled={sending}>
              {sending ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.sendButtonText}>Send gift</Text>}
            </Pressable>
          </ScrollView>
        </GlassSurface>
      </View>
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
  label: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey500,
    marginBottom: 6,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 14,
    justifyContent: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 46,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingHorizontal: 12,
    marginBottom: 14,
  },
  selectedText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  suggestions: {
    marginTop: -8,
    marginBottom: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  suggestionText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  segmentButton: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  segmentButtonActive: {
    backgroundColor: COLORS.crimson,
  },
  segmentText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  segmentTextActive: {
    color: '#ffffff',
  },
  pricePreview: {
    marginTop: -8,
    marginBottom: 14,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  priceStrike: {
    color: COLORS.grey500,
    textDecorationLine: 'line-through',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 10,
  },
  success: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 10,
  },
  sendButton: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.crimson,
  },
  sendButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#ffffff',
  },
});
