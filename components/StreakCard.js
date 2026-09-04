import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { useAuth } from '../contexts/AuthContext';
import { useStreak } from '../contexts/StreakContext';

export default function StreakCard() {
  const { user } = useAuth();
  const { streak } = useStreak();

  return (
    <GlassSurface radius={18} intensity={40} contentStyle={styles.content}>
      <View style={styles.row}>
        <LinearGradient
          colors={['#ffc266', '#ff7a1a', '#e6420a']}
          start={{ x: 0.2, y: 0.1 }}
          end={{ x: 0.8, y: 1 }}
          style={styles.flameBadge}
        >
          <Ionicons name="flame" size={22} color="#fff5e6" />
        </LinearGradient>
        <Text style={styles.text}>Streak: {user ? streak : 0}</Text>
      </View>
      {!user && <Text style={styles.hint}>Log in to start tracking your streak</Text>}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  flameBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#ff7a1a',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 8,
    elevation: 6,
  },
  text: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  hint: {
    marginTop: 6,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.5)',
  },
});
