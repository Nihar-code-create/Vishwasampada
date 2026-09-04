import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { getInstalledApps } from '../lib/installedApps';

export default function AppPickerDialog({ visible, excludePackages, onPick, onClose }) {
  const [search, setSearch] = useState('');
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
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
  }, [visible]);

  if (!visible) return null;

  const query = search.trim().toLowerCase();
  const filtered = apps.filter((app) => {
    if (excludePackages.includes(app.packageName)) return false;
    if (!query) return true;
    return app.label?.toLowerCase().includes(query);
  });

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.centerWrap} pointerEvents="box-none">
          <GlassSurface
            radius={24}
            intensity={100}
            overlayOpacity={1}
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Add Apps</Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={20} color={COLORS.textPrimary} />
              </Pressable>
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
                    {app.icon ? (
                      <Image source={{ uri: app.icon }} style={styles.icon} />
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
          </GlassSurface>
        </View>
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
    marginBottom: 14,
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
