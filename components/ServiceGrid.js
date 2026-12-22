import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { useNotifications } from '../contexts/NotificationsContext';

const SERVICES = [
  { key: 'games', title: 'Games', icon: 'game-controller-outline' },
  { key: 'ebooks', title: 'E-Books', icon: 'book-outline' },
  { key: 'videos', title: 'Videos', icon: 'film-outline' },
  { key: 'gallery', title: 'Gallery', icon: 'images-outline' },
  { key: 'services', title: 'Services', icon: 'briefcase-outline' },
  { key: 'events', title: 'Events', icon: 'calendar-outline' },
  { key: 'notifications', title: 'Notices', icon: 'notifications-outline' },
  { key: 'more', title: 'More', icon: 'ellipsis-horizontal-circle-outline' },
];
const COLUMNS = 3;

// Chunks into rows of COLUMNS, padding a short last row with invisible
// spacers (rather than stretching its tiles) so every tile stays the same
// size regardless of how many items SERVICES has.
function chunkIntoRows(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) {
    const row = items.slice(i, i + size);
    while (row.length < size) row.push(null);
    rows.push(row);
  }
  return rows;
}

export default function ServiceGrid({ onNavigate }) {
  const { unreadCount } = useNotifications();
  const rows = chunkIntoRows(SERVICES, COLUMNS);

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((service, index) =>
            service ? (
              <Pressable key={service.key} style={styles.card} onPress={() => onNavigate?.(service.key)}>
                <GlassSurface contentStyle={styles.cardContent} radius={18}>
                  <View style={styles.touchArea}>
                    <View style={styles.iconWrap}>
                      <Ionicons name={service.icon} size={26} color={COLORS.grey100} />
                      {service.key === 'notifications' && unreadCount > 0 && (
                        <View style={styles.badge}>
                          <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.caption}>{service.title}</Text>
                  </View>
                </GlassSurface>
              </Pressable>
            ) : (
              <View key={`spacer-${index}`} style={styles.card} />
            )
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  card: {
    flex: 1,
  },
  cardContent: {
    padding: 0,
  },
  touchArea: {
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 8,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    color: '#ffffff',
  },
  caption: {
    color: COLORS.ink,
    fontFamily: FONTS.semiBold,
    fontSize: 13,
  },
});
