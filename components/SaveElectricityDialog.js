import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { APPLIANCES } from '../constants/appliances';

const COLUMNS = 3;

function TipList({ icon, iconColor, title, tips }) {
  return (
    <View style={styles.tipSection}>
      <View style={styles.tipSectionHeader}>
        <Ionicons name={icon} size={16} color={iconColor} />
        <Text style={styles.tipSectionTitle}>{title}</Text>
      </View>
      {tips.map((tip, index) => (
        <View key={index} style={styles.tipRow}>
          <View style={[styles.tipBullet, { backgroundColor: iconColor }]} />
          <Text style={styles.tipText}>{tip}</Text>
        </View>
      ))}
    </View>
  );
}

function ApplianceDetail({ appliance, onBack }) {
  return (
    <>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={10} style={styles.backButton}>
          <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <View style={styles.backButton} />
      </View>

      <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailScrollContent}>
        <View style={styles.detailIdentity}>
          <LinearGradient
            colors={COLORS.placeholder}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.detailIcon}
          >
            <MaterialCommunityIcons name={appliance.icon} size={34} color="#ffffff" />
          </LinearGradient>
          <Text style={styles.detailTitle}>{appliance.label}</Text>
        </View>

        <View style={styles.statRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Power Draw</Text>
            <Text style={styles.statValue}>{appliance.watts}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Typical Usage</Text>
            <Text style={styles.statValue}>{appliance.usage}</Text>
          </View>
        </View>

        <TipList
          icon="trending-down-outline"
          iconColor="#16a34a"
          title="How to Reduce Units"
          tips={appliance.reduceTips}
        />

        <TipList
          icon="checkmark-circle-outline"
          iconColor={COLORS.textAccent}
          title="Using It Properly"
          tips={appliance.useTips}
        />
      </ScrollView>
    </>
  );
}

export default function SaveElectricityDialog({ visible, onClose }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);

  if (!visible) return null;

  const query = search.trim().toLowerCase();
  const filtered = APPLIANCES.filter((a) => !query || a.label.toLowerCase().includes(query));

  const handleClose = () => {
    setSearch('');
    setSelected(null);
    onClose();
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
            {selected ? (
              <ApplianceDetail appliance={selected} onBack={() => setSelected(null)} />
            ) : (
              <>
                <View style={styles.header}>
                  <Text style={styles.title}>Save Electricity</Text>
                  <Pressable onPress={handleClose} hitSlop={10}>
                    <Ionicons name="close" size={20} color={COLORS.textPrimary} />
                  </Pressable>
                </View>

                <View style={styles.searchWrap}>
                  <Ionicons name="search-outline" size={16} color="rgba(0,0,0,0.4)" style={styles.searchIcon} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search appliances..."
                    placeholderTextColor="rgba(0,0,0,0.4)"
                    value={search}
                    onChangeText={setSearch}
                    autoCapitalize="none"
                  />
                </View>

                <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                  <View style={styles.grid}>
                    {filtered.map((appliance) => (
                      <Pressable
                        key={appliance.key}
                        style={styles.gridItem}
                        onPress={() => setSelected(appliance)}
                      >
                        <LinearGradient
                          colors={COLORS.placeholder}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.gridIcon}
                        >
                          <MaterialCommunityIcons name={appliance.icon} size={26} color="#ffffff" />
                        </LinearGradient>
                        <Text style={styles.gridLabel} numberOfLines={2}>
                          {appliance.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>

                  {filtered.length === 0 && <Text style={styles.empty}>No appliances found</Text>}
                </ScrollView>
              </>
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
    maxWidth: 420,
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
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.18)',
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  list: {
    maxHeight: 380,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridItem: {
    width: `${100 / COLUMNS - 3}%`,
    alignItems: 'center',
    paddingVertical: 8,
  },
  gridIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridLabel: {
    marginTop: 6,
    textAlign: 'center',
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: COLORS.textPrimary,
  },
  empty: {
    paddingVertical: 20,
    textAlign: 'center',
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.45)',
  },
  detailScroll: {
    maxHeight: 440,
  },
  detailScrollContent: {
    paddingBottom: 12,
  },
  detailIdentity: {
    alignItems: 'center',
    marginBottom: 16,
  },
  detailIcon: {
    width: 72,
    height: 72,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  detailTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  statRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  statCard: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.1)',
    padding: 12,
  },
  statLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 4,
  },
  statValue: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
    lineHeight: 18,
  },
  tipSection: {
    marginBottom: 18,
  },
  tipSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  tipSectionTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
    paddingRight: 4,
  },
  tipBullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 6,
  },
  tipText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(0,0,0,0.75)',
  },
});
