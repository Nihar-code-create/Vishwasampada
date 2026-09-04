import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const SERVICES = [
  { title: 'Service 1', Icon: Ionicons, name: 'construct-outline' },
  { title: 'Service 2', Icon: Ionicons, name: 'color-palette-outline' },
  { title: 'Service 3', Icon: Ionicons, name: 'cube-outline' },
  { title: 'Service 4', Icon: MaterialCommunityIcons, name: 'truck-delivery-outline' },
  { title: 'Service 5', Icon: Ionicons, name: 'briefcase-outline' },
  { title: 'Service 6', Icon: Ionicons, name: 'stats-chart-outline' },
];

export default function ServiceGrid() {
  const rows = [SERVICES.slice(0, 3), SERVICES.slice(3, 6)];

  return (
    <View style={styles.grid}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((service) => (
            <GlassSurface
              key={service.title}
              style={styles.card}
              contentStyle={styles.cardContent}
              intensity={45}
              radius={20}
            >
              <LinearGradient
                colors={COLORS.placeholder}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.image}
              >
                <service.Icon name={service.name} size={26} color="#ffffff" />
              </LinearGradient>
              <Text style={styles.caption}>{service.title}</Text>
            </GlassSurface>
          ))}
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
    padding: 10,
    alignItems: 'center',
  },
  image: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    marginTop: 8,
    color: COLORS.textPrimary,
    fontFamily: FONTS.medium,
    fontSize: 12,
    letterSpacing: 0.3,
  },
});
