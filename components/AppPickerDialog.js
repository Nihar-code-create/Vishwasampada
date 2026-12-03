import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';
import { getInstalledApps } from '../lib/installedApps';

// Plain content, no Modal of its own — the caller (StrictModeDialog) renders
// this in place of its main content, inside the single Modal it already
// owns. Android does not reliably deliver touches to a second Modal stacked
// on top of a first one, which is what a separate Modal here would be.
export default function AppPickerDialog({ excludePackages, onPick, onBack }) {
  const [search, setSearch] = useState('');
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [brokenIcons, setBrokenIcons] = useState({});

  useEffect(() => {
    let cancelled = false;
    getInstalledApps().then(({ data, error: loadError }) => {
      if (cancelled) return;
      setLoading(false);
      if (loadError) {
        setError(loadError.message);
        setApps([]);
        return;
      }
      setApps(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const query = search.trim().toLowerCase();
  const filtered = apps.filter((app) => {
    if (excludePackages.includes(app.packageName)) return false;
    if (!query) return true;
    return app.label?.toLowerCase().includes(query);
  });

  return (
    <View>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.backButton}>
          <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.title}>Add Apps</Text>
        <View style={styles.backButton} />
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder="Search apps..."
        placeholderTextColor="rgba(0,0,0,0.4)"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
      />

      {loading && <ActivityIndicator style={styles.loading} color={COLORS.textAccent} />}

      {!!error && !loading && <Text style={styles.error}>{error}</Text>}

      {!loading && !error && (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {filtered.map((app) => (
            <Pressable key={app.packageName} style={styles.row} onPress={() => onPick(app)}>
              {app.icon && !brokenIcons[app.packageName] ? (
                <Image
                  source={{ uri: app.icon }}
                  style={styles.icon}
                  resizeMode="contain"
                  onError={() => setBrokenIcons((prev) => ({ ...prev, [app.packageName]: true }))}
                />
              ) : (
                <View style={styles.iconFallback}>
                  <Ionicons name="apps-outline" size={18} color={COLORS.textPrimary} />
                </View>
              )}
              <Text style={styles.rowText} numberOfLines={1}>
                {app.label}
              </Text>
              <Ionicons name="add-circle-outline" size={20} color={COLORS.textAccent} />
            </Pressable>
          ))}

          {filtered.length === 0 && <Text style={styles.empty}>No apps found</Text>}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 60,
  },
  backText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  searchInput: {
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  loading: {
    marginVertical: 20,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#b91c1c',
    textAlign: 'center',
    paddingVertical: 20,
  },
  list: {
    maxHeight: 340,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  iconFallback: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  empty: {
    paddingVertical: 20,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
  },
});
