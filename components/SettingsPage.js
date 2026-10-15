import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';

export default function SettingsPage({ onNavigate }) {
  const { isAdmin } = useAuth();

  if (!isAdmin) {
    return <Text style={styles.empty}>Nothing here yet.</Text>;
  }

  return (
    <View style={styles.row}>
      <Pressable style={styles.cardWrap} onPress={() => onNavigate?.('users')}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
          <LinearGradient
            colors={COLORS.placeholder}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconWrap}
          >
            <Ionicons name="people-outline" size={26} color="#ffffff" />
          </LinearGradient>
          <Text style={styles.caption}>USERS</Text>
        </GlassSurface>
      </Pressable>

      <Pressable style={styles.cardWrap} onPress={() => onNavigate?.('tutorRequests')}>
        <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
          <LinearGradient
            colors={COLORS.placeholder}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iconWrap}
          >
            <Ionicons name="id-card-outline" size={26} color="#ffffff" />
          </LinearGradient>
          <Text style={styles.caption}>TUTOR REQUESTS</Text>
        </GlassSurface>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  cardWrap: {
    width: 96,
  },
  card: {
    flex: 1,
  },
  cardContent: {
    padding: 10,
    alignItems: 'center',
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    marginTop: 8,
    color: COLORS.textPrimary,
    fontFamily: FONTS.medium,
    fontSize: 12,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  empty: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.6)',
  },
});
