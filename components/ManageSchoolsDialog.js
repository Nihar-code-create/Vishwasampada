import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import ConfirmDialog from './ConfirmDialog';
import { COLORS, FONTS } from '../constants/theme';
import {
  addSchoolAlias,
  createSchool,
  deleteSchool,
  fetchAdminSchools,
  removeSchoolAlias,
  updateSchool,
} from '../lib/schools';

const SEARCH_DEBOUNCE_MS = 300;

// Mod-only (see SettingsPage) school directory management: add/delete a
// school, and attach alternate names ("aliases") to one — e.g. "Sarada
// High School" and "Sarada Public School" both pointing at the canonical
// "Sarada School" — so sign-up's SchoolPicker still resolves any of those
// spellings to the same school_id instead of missing it or letting it
// become a near-duplicate row. SchoolPicker itself is read-only now; this
// dialog is the only place schools get created.
export default function ManageSchoolsDialog({ visible, onClose }) {
  const [search, setSearch] = useState('');
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newArea, setNewArea] = useState('');
  const [newCity, setNewCity] = useState('');
  const [adding, setAdding] = useState(false);

  // One free-typed alias draft per school row, keyed by school id.
  const [aliasDrafts, setAliasDrafts] = useState({});
  const [savingAliasFor, setSavingAliasFor] = useState(null);

  // The school currently being renamed/relocated, if any — only one row
  // can be in edit mode at a time.
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editCity, setEditCity] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = async (query) => {
    setLoading(true);
    const { schools: list, error: loadError } = await fetchAdminSchools(query);
    setSchools(list);
    setError(loadError ? loadError.message || 'Could not load schools.' : '');
    setLoading(false);
  };

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => load(search), search ? SEARCH_DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, search]);

  if (!visible) return null;

  const handleClose = () => {
    setSearch('');
    setAddOpen(false);
    setNewName('');
    setNewArea('');
    setNewCity('');
    setEditingId(null);
    setDeleteTarget(null);
    setError('');
    onClose();
  };

  const startEdit = (school) => {
    setEditingId(school.id);
    setEditName(school.name);
    setEditArea(school.area || '');
    setEditCity(school.city || '');
    setError('');
  };

  const cancelEdit = () => setEditingId(null);

  const handleSaveEdit = async () => {
    const name = editName.trim();
    if (!name || !editingId) return;
    setSavingEdit(true);
    setError('');
    const { school, error: saveError } = await updateSchool(editingId, {
      name,
      area: editArea.trim(),
      city: editCity.trim(),
    });
    setSavingEdit(false);
    if (saveError) {
      setError(saveError.message || 'Could not save changes.');
      return;
    }
    setEditingId(null);
    setSchools((prev) => prev.map((s) => (s.id === school.id ? { ...s, ...school } : s)));
  };

  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) return;
    setAdding(true);
    setError('');
    const { school, error: addError } = await createSchool({ name, area: newArea.trim(), city: newCity.trim() });
    setAdding(false);
    if (addError) {
      setError(addError.message || 'Could not add school.');
      return;
    }
    setNewName('');
    setNewArea('');
    setNewCity('');
    setAddOpen(false);
    setSchools((prev) => [{ ...school, aliases: [] }, ...prev.filter((s) => s.id !== school.id)]);
  };

  const handleAddAlias = async (schoolId) => {
    const alias = (aliasDrafts[schoolId] || '').trim();
    if (!alias) return;
    setSavingAliasFor(schoolId);
    setError('');
    const { alias: created, error: aliasError } = await addSchoolAlias(schoolId, alias);
    setSavingAliasFor(null);
    if (aliasError) {
      setError(aliasError.message || 'Could not add alias.');
      return;
    }
    setAliasDrafts((prev) => ({ ...prev, [schoolId]: '' }));
    setSchools((prev) => prev.map((s) => (s.id === schoolId ? { ...s, aliases: [...s.aliases, created] } : s)));
  };

  const handleRemoveAlias = async (schoolId, aliasId) => {
    setError('');
    const { error: removeError } = await removeSchoolAlias(schoolId, aliasId);
    if (removeError) {
      setError(removeError.message || 'Could not remove alias.');
      return;
    }
    setSchools((prev) =>
      prev.map((s) => (s.id === schoolId ? { ...s, aliases: s.aliases.filter((a) => a.id !== aliasId) } : s))
    );
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    setError('');
    const { error: deleteError } = await deleteSchool(target.id);
    if (deleteError) {
      setError(deleteError.message || 'Could not delete school.');
      return;
    }
    setSchools((prev) => prev.filter((s) => s.id !== target.id));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <View style={styles.centerWrap} pointerEvents="box-none">
          <GlassSurface
            radius={24}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Manage Schools</Text>
              <Pressable onPress={handleClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.searchRow}>
              <Ionicons name="search-outline" size={16} color="rgba(255,255,255,0.4)" style={styles.searchIcon} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search schools..."
                placeholderTextColor="rgba(255,255,255,0.4)"
                value={search}
                onChangeText={setSearch}
                autoCapitalize="none"
              />
            </View>

            <Pressable style={styles.addToggle} onPress={() => setAddOpen((v) => !v)}>
              <Ionicons
                name={addOpen ? 'remove-circle-outline' : 'add-circle-outline'}
                size={16}
                color={COLORS.grey100}
              />
              <Text style={styles.addToggleText}>{addOpen ? 'Cancel' : 'Add School'}</Text>
            </Pressable>

            {addOpen && (
              <View style={styles.addForm}>
                <TextInput
                  style={styles.addInput}
                  placeholder="School name"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={newName}
                  onChangeText={setNewName}
                />
                <TextInput
                  style={styles.addInput}
                  placeholder="Area / address"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={newArea}
                  onChangeText={setNewArea}
                />
                <TextInput
                  style={styles.addInput}
                  placeholder="City (optional)"
                  placeholderTextColor="rgba(255,255,255,0.4)"
                  value={newCity}
                  onChangeText={setNewCity}
                />
                <Pressable
                  style={[styles.addSaveButton, !newName.trim() && styles.addSaveButtonDisabled]}
                  onPress={handleAdd}
                  disabled={adding || !newName.trim()}
                >
                  {adding ? (
                    <ActivityIndicator size="small" color="#1c1408" />
                  ) : (
                    <Text style={styles.addSaveText}>Save School</Text>
                  )}
                </Pressable>
              </View>
            )}

            {!!error && <Text style={styles.error}>{error}</Text>}

            {loading && <ActivityIndicator style={styles.loading} />}

            {!loading && (
              <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                {schools.map((school) => (
                  <View key={school.id} style={styles.schoolCard}>
                    {editingId === school.id ? (
                      <View style={styles.editForm}>
                        <TextInput
                          style={styles.addInput}
                          placeholder="School name"
                          placeholderTextColor="rgba(255,255,255,0.4)"
                          value={editName}
                          onChangeText={setEditName}
                        />
                        <TextInput
                          style={styles.addInput}
                          placeholder="Area / address"
                          placeholderTextColor="rgba(255,255,255,0.4)"
                          value={editArea}
                          onChangeText={setEditArea}
                        />
                        <TextInput
                          style={styles.addInput}
                          placeholder="City (optional)"
                          placeholderTextColor="rgba(255,255,255,0.4)"
                          value={editCity}
                          onChangeText={setEditCity}
                        />
                        <View style={styles.editFormActions}>
                          <Pressable style={styles.editCancelButton} onPress={cancelEdit} disabled={savingEdit}>
                            <Text style={styles.editCancelText}>Cancel</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.addSaveButton, styles.editSaveButton, !editName.trim() && styles.addSaveButtonDisabled]}
                            onPress={handleSaveEdit}
                            disabled={savingEdit || !editName.trim()}
                          >
                            {savingEdit ? (
                              <ActivityIndicator size="small" color="#1c1408" />
                            ) : (
                              <Text style={styles.addSaveText}>Save</Text>
                            )}
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.schoolRow}>
                        <View style={styles.schoolText}>
                          <Text style={styles.schoolName} numberOfLines={1}>
                            {school.name}
                          </Text>
                          {!!(school.area || school.city) && (
                            <Text style={styles.schoolMeta} numberOfLines={1}>
                              {[school.area, school.city].filter(Boolean).join(', ')}
                            </Text>
                          )}
                        </View>
                        <Pressable onPress={() => startEdit(school)} hitSlop={8} style={styles.rowActionButton}>
                          <Ionicons name="pencil-outline" size={18} color={COLORS.grey300} />
                        </Pressable>
                        <Pressable onPress={() => setDeleteTarget(school)} hitSlop={8} style={styles.rowActionButton}>
                          <Ionicons name="trash-outline" size={18} color={COLORS.grey100} />
                        </Pressable>
                      </View>
                    )}

                    {school.aliases.length > 0 && (
                      <View style={styles.aliasWrap}>
                        {school.aliases.map((a) => (
                          <View key={a.id} style={styles.aliasChip}>
                            <Text style={styles.aliasChipText} numberOfLines={1}>
                              {a.alias}
                            </Text>
                            <Pressable onPress={() => handleRemoveAlias(school.id, a.id)} hitSlop={6}>
                              <Ionicons name="close" size={12} color="rgba(255,255,255,0.5)" />
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={styles.aliasAddRow}>
                      <TextInput
                        style={styles.aliasInput}
                        placeholder="Add alternative name..."
                        placeholderTextColor="rgba(255,255,255,0.4)"
                        value={aliasDrafts[school.id] || ''}
                        onChangeText={(text) => setAliasDrafts((prev) => ({ ...prev, [school.id]: text }))}
                        onSubmitEditing={() => handleAddAlias(school.id)}
                      />
                      <Pressable
                        style={styles.aliasAddButton}
                        onPress={() => handleAddAlias(school.id)}
                        disabled={savingAliasFor === school.id || !(aliasDrafts[school.id] || '').trim()}
                      >
                        {savingAliasFor === school.id ? (
                          <ActivityIndicator size="small" color={COLORS.grey100} />
                        ) : (
                          <Ionicons name="add" size={16} color={COLORS.grey100} />
                        )}
                      </Pressable>
                    </View>
                  </View>
                ))}

                {schools.length === 0 && <Text style={styles.empty}>No schools found.</Text>}
              </ScrollView>
            )}
          </GlassSurface>
        </View>
      </View>

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Delete this school?"
        message={`This removes "${deleteTarget?.name}" and its alternate names. Anyone whose profile points at it just loses that link — their account isn't affected.`}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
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
    maxHeight: '85%',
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
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginBottom: 10,
  },
  addToggleText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.grey100,
  },
  addForm: {
    gap: 8,
    marginBottom: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  addInput: {
    height: 42,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.glassTop,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  addSaveButton: {
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.textAccent,
  },
  addSaveButtonDisabled: {
    opacity: 0.5,
  },
  addSaveText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#1c1408',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.grey100,
    marginBottom: 10,
  },
  loading: {
    marginVertical: 20,
  },
  list: {
    maxHeight: 360,
  },
  schoolCard: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
    gap: 8,
  },
  schoolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowActionButton: {
    padding: 2,
  },
  schoolText: {
    flex: 1,
  },
  schoolName: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  schoolMeta: {
    marginTop: 2,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
  },
  editForm: {
    gap: 8,
  },
  editFormActions: {
    flexDirection: 'row',
    gap: 8,
  },
  editCancelButton: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  editCancelText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  editSaveButton: {
    flex: 1,
  },
  aliasWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  aliasChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    maxWidth: 220,
  },
  aliasChipText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.textPrimary,
  },
  aliasAddRow: {
    flexDirection: 'row',
    gap: 8,
  },
  aliasInput: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  aliasAddButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  empty: {
    paddingVertical: 20,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.grey500,
  },
});
