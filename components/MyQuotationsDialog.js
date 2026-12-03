import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import ConfirmDialog from './ConfirmDialog';
import { COLORS, FONTS } from '../constants/theme';
import { deleteDirectorQuote, editDirectorQuote } from '../lib/directorQuotes';

const MAX_LENGTH = 500;

function daysUntilLabel(daysUntilShown) {
  if (daysUntilShown === null) return '';
  if (daysUntilShown === 0) return "Showing today";
  return `In ${daysUntilShown} day${daysUntilShown === 1 ? '' : 's'}`;
}

// A director's full queue of deployed quotations, each editable or
// deletable in place — see QuoteOfDay.js for where this opens from.
export default function MyQuotationsDialog({ visible, quotes, onClose, onChanged }) {
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setEditingId(null);
      setEditText('');
      setConfirmDeleteId(null);
      setError('');
    }
  }, [visible]);

  if (!visible) return null;

  const startEdit = (quote) => {
    setError('');
    setEditingId(quote.id);
    setEditText(quote.quoteText);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText('');
  };

  const saveEdit = async () => {
    const trimmed = editText.trim();
    if (!trimmed) {
      setError('Write your quotation first.');
      return;
    }
    const { error: saveError } = await editDirectorQuote(editingId, trimmed);
    if (saveError) {
      setError(saveError.message || 'Could not save your changes. Please try again.');
      return;
    }
    setEditingId(null);
    setEditText('');
    await onChanged();
  };

  const confirmDelete = async () => {
    const quoteId = confirmDeleteId;
    setConfirmDeleteId(null);
    setDeletingId(quoteId);
    const { error: deleteError } = await deleteDirectorQuote(quoteId);
    setDeletingId(null);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete your quotation. Please try again.');
      return;
    }
    await onChanged();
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
              <Text style={styles.title}>Your quotations</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            {!!error && <Text style={styles.error}>{error}</Text>}

            {quotes.length === 0 ? (
              <Text style={styles.empty}>You haven&apos;t deployed any quotations yet.</Text>
            ) : (
              <FlatList
                data={quotes}
                keyExtractor={(item) => item.id}
                style={styles.list}
                renderItem={({ item }) => {
                  const isEditing = editingId === item.id;
                  return (
                    <View style={styles.row}>
                      {isEditing ? (
                        <View>
                          <TextInput
                            style={styles.input}
                            value={editText}
                            onChangeText={(text) => setEditText(text.slice(0, MAX_LENGTH))}
                            multiline
                            autoFocus
                          />
                          <Text style={styles.counter}>{editText.trim().length}/{MAX_LENGTH}</Text>
                          <View style={styles.editActions}>
                            <Pressable style={styles.cancelButton} onPress={cancelEdit}>
                              <Text style={styles.cancelText}>Cancel</Text>
                            </Pressable>
                            <Pressable style={styles.saveButton} onPress={saveEdit}>
                              <LinearGradient
                                colors={COLORS.indicator}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={styles.saveFill}
                              >
                                <Text style={styles.saveText}>Save</Text>
                              </LinearGradient>
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <View>
                          <Text style={styles.quoteText}>&ldquo;{item.quoteText}&rdquo;</Text>
                          <View style={styles.rowFooter}>
                            <Text style={styles.daysLabel}>{daysUntilLabel(item.daysUntilShown)}</Text>
                            <View style={styles.rowActions}>
                              <Pressable style={styles.iconButton} onPress={() => startEdit(item)} hitSlop={8}>
                                <Ionicons name="pencil-outline" size={17} color={COLORS.ink} />
                              </Pressable>
                              <Pressable
                                style={styles.iconButton}
                                onPress={() => setConfirmDeleteId(item.id)}
                                hitSlop={8}
                                disabled={deletingId === item.id}
                              >
                                {deletingId === item.id ? (
                                  <ActivityIndicator size="small" color={COLORS.crimson} />
                                ) : (
                                  <Ionicons name="trash-outline" size={17} color={COLORS.crimson} />
                                )}
                              </Pressable>
                            </View>
                          </View>
                        </View>
                      )}
                    </View>
                  );
                }}
              />
            )}
          </GlassSurface>
        </KeyboardAvoidingView>
      </View>

      <ConfirmDialog
        visible={!!confirmDeleteId}
        title="Delete this quotation?"
        message="This removes it from your queue for good."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={confirmDelete}
        onCancel={() => setConfirmDeleteId(null)}
      />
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
    maxHeight: '80%',
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    paddingVertical: 12,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginBottom: 10,
  },
  list: {
    maxHeight: 420,
  },
  row: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  quoteText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.ink,
  },
  rowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  daysLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.mutedInk,
  },
  rowActions: {
    flexDirection: 'row',
    gap: 14,
  },
  iconButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    minHeight: 80,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    textAlignVertical: 'top',
  },
  counter: {
    marginTop: 4,
    alignSelf: 'flex-end',
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.4)',
  },
  editActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  cancelButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  cancelText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.ink,
  },
  saveButton: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
  },
  saveFill: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#1c1408',
  },
});
