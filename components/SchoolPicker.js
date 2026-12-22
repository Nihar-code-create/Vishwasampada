import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, FONTS } from '../constants/theme';
import { searchSchools } from '../lib/schools';

const SEARCH_DEBOUNCE_MS = 300;

// Type-ahead search against the shared `schools` table (see
// aws/schema.sql), used by AuthModal's sign-up form wherever a school name
// is required. Read-only — adding a school is mod-only now (Settings >
// Manage Schools, see ManageSchoolsDialog), so a school missing here just
// has to be added there first; search also matches any alias a mod has
// registered for a school (see school_aliases), so "Sarada High School"
// still resolves to the canonical "Sarada School" if that alias exists.
// `selected` is {id, name, area, city} | null; onSelect fires with that
// same shape once a result is picked; onClear fires the moment the typed
// text no longer matches the previously selected school, so a stale
// school id can't ride along silently after the text is edited.
export default function SchoolPicker({ selected, onSelect, onClear, onFocus, placeholder = 'School name' }) {
  const [query, setQuery] = useState(selected?.name || '');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const { schools } = await searchSchools(q);
      setResults(schools);
      setLoading(false);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
  }, [query, open]);

  const handleChangeText = (text) => {
    setQuery(text);
    setOpen(true);
    if (selected) onClear?.();
  };

  const selectSchool = (school) => {
    setQuery(school.name);
    onSelect(school);
    setOpen(false);
  };

  return (
    <View style={styles.field}>
      <TextInput
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor="rgba(255,255,255,0.4)"
        value={query}
        onChangeText={handleChangeText}
        onFocus={() => {
          setOpen(true);
          onFocus?.();
        }}
      />
      {!!selected?.area && !open && <Text style={styles.selectedArea}>{selected.area}</Text>}

      {open && query.trim().length > 0 && (
        <View style={styles.panel}>
          {loading && <ActivityIndicator style={styles.loading} />}

          {!loading &&
            results.map((school) => (
              <Pressable key={school.id} style={styles.resultRow} onPress={() => selectSchool(school)}>
                <Text style={styles.resultName} numberOfLines={1}>
                  {school.name}
                </Text>
                {!!school.area && (
                  <Text style={styles.resultArea} numberOfLines={1}>
                    {school.area}
                  </Text>
                )}
              </Pressable>
            ))}

          {!loading && results.length === 0 && (
            <Text style={styles.empty}>No matches. Ask a mod to add your school in Settings.</Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    marginBottom: 10,
  },
  input: {
    height: 46,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  selectedArea: {
    marginTop: 4,
    marginLeft: 4,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.grey500,
  },
  panel: {
    marginTop: 4,
    borderRadius: 12,
    backgroundColor: COLORS.bgElevated2,
    borderWidth: 1,
    borderColor: COLORS.glassBorder2,
    overflow: 'hidden',
    maxHeight: 240,
  },
  loading: {
    marginVertical: 10,
  },
  resultRow: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.glassBorder2,
  },
  resultName: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  resultArea: {
    marginTop: 2,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.grey500,
  },
  empty: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.grey500,
  },
});
