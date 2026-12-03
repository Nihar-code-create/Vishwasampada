import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS } from '../constants/theme';
import { MORE_FEATURES } from '../constants/moreFeatures';
import { useLanguage } from '../contexts/LanguageContext';

const CARD_WIDTH = 104;
const ICON_SIZE = 56;

// Home-screen shortcut to the three More-page features — same cards,
// laid out as a horizontal scroller instead of MorePage's grid. Tapping
// one hands the key up to App.js (onPressFeature), which switches to the
// More tab (animating the bottom bar the normal way) and tells MorePage to
// auto-open that card's dialog once it lands there.
export default function UniqueFeaturesRow({ onPressFeature }) {
  const { t, fonts } = useLanguage();

  return (
    <View>
      <Text style={[styles.heading, { fontFamily: fonts.semiBold }]}>{t('home.uniqueFeatures')}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {MORE_FEATURES.map((feature) => (
          <Pressable key={feature.key} style={styles.cardWrap} onPress={() => onPressFeature?.(feature.key)}>
            <GlassSurface style={styles.card} contentStyle={styles.cardContent} radius={20}>
              <LinearGradient
                colors={feature.gradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iconWrap}
              >
                <Ionicons name={feature.icon} size={24} color={feature.iconColor || '#ffffff'} />
              </LinearGradient>
              <Text style={[styles.caption, { fontFamily: fonts.medium }]}>{t(feature.captionKey)}</Text>
            </GlassSurface>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: '#ffffff',
    marginBottom: 10,
  },
  row: {
    gap: 12,
    paddingRight: 4,
  },
  cardWrap: {
    width: CARD_WIDTH,
  },
  card: {
    flex: 1,
  },
  cardContent: {
    padding: 10,
    alignItems: 'center',
  },
  iconWrap: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    marginTop: 8,
    color: COLORS.textPrimary,
    fontSize: 12,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
