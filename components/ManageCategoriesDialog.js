import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

// Mod-only. Generic over books/videos — `categories` is the current
// distinct list, `onRename(from, to)` does the actual rename-or-merge
// (typing an existing category's name as `to` merges `from` into it,
// since both just become one `update ... set category = :to` on the
// server). Renaming in place rather than a separate text field keeps this
// to one tap-to-edit row instead of a second dialog.
export default function ManageCategoriesDialog({ visible, categories, onRename, onClose }) {
  const [editingCategory, setEditingCategory] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!visible) return null;

  const startEdit = (category) => {
    setEditingCategory(category);
    setDraftName(category);
    setError('');
  };

  const cancelEdit = () => {
    setEditingCategory(null);
    setDraftName('');
    setError('');
  };

  const handleSave = async () => {
    const to = draftName.trim();
    if (!to) {
      setError('Enter a category name.');
      return;
    }
    if (to === editingCategory) {
      cancelEdit();
      return;
    }
    setSaving(true);
    setError('');
    const { error: renameError } = await onRename(editingCategory, to);
    setSaving(false);
    if (renameError) {
      setError(renameError.message || 'Could not rename this category.');
      return;
    }
    cancelEdit();
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Manage Categories</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.helperText}>
            Tap a category to rename it. Renaming to a name that already exists merges the two.
          </Text>

          <ScrollView showsVerticalScrollIndicator={false}>
            {categories.map((category) => {
              const isEditing = editingCategory === category;
              return (
                <View key={category} style={styles.row}>
                  {isEditing ? (
                    <>
                      <TextInput
                        style={styles.input}
                        value={draftName}
                        onChangeText={setDraftName}
                        autoFocus
                        placeholder="Category name"
                        placeholderTextColor="rgba(0,0,0,0.4)"
                      />
                      <Pressable style={styles.iconButton} onPress={handleSave} disabled={saving} hitSlop={8}>
                        {saving ? (
                          <ActivityIndicator size="small" color="#16a34a" />
                        ) : (
                          <Ionicons name="checkmark" size={18} color="#16a34a" />
                        )}
                      </Pressable>
                      <Pressable style={styles.iconButton} onPress={cancelEdit} disabled={saving} hitSlop={8}>
                        <Ionicons name="close" size={18} color="rgba(0,0,0,0.5)" />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Text style={styles.rowText}>{category}</Text>
                      <Pressable style={styles.iconButton} onPress={() => startEdit(category)} hitSlop={8}>
                        <Ionicons name="pencil-outline" size={16} color="rgba(0,0,0,0.55)" />
                      </Pressable>
                    </>
                  )}
                </View>
              );
            })}
          </ScrollView>

          {!!error && <Text style={styles.error}>{error}</Text>}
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
    maxWidth: 400,
    maxHeight: '75%',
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
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  rowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  input: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 12,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  iconButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 10,
  },
});
