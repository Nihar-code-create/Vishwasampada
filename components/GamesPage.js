import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const GAMES = [
  { key: 'sudoku', title: 'Sudoku', image: require('../assets/games/sudoku.png') },
  { key: 'matchsticks', title: 'Matchsticks', image: require('../assets/games/matchsticks.png') },
  { key: 'vedicmaths', title: 'Quick Math', image: require('../assets/games/vedicmaths.png') },
  { key: 'memorycards', title: 'Memory Cards', image: require('../assets/games/memorycards.png') },
  { key: 'wordscramble', title: 'Word Scramble', image: require('../assets/games/wordscramble.png') },
  { key: 'patternflash', title: 'Pattern Flash', image: require('../assets/games/patternflash.png') },
];

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const ROW_GAP = 12;
const CARD_PADDING = 10;
const COLUMNS = 3;

export default function GamesPage({ onOpenGame }) {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const cardWidth = Math.floor((contentWidth - ROW_GAP * (COLUMNS - 1)) / COLUMNS);
  const imageSize = cardWidth - CARD_PADDING * 2;

  return (
    <View style={styles.row}>
      {GAMES.map((game) => (
        <Pressable
          key={game.key}
          style={{ width: cardWidth }}
          onPress={() => onOpenGame(game.key)}
        >
          <GlassSurface style={styles.card} contentStyle={styles.cardContent} intensity={45} radius={20}>
            {game.image ? (
              <Image
                source={game.image}
                style={{ width: imageSize, height: imageSize, borderRadius: 18 }}
                resizeMode="cover"
              />
            ) : (
              <LinearGradient
                colors={COLORS.placeholder}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ width: imageSize, height: imageSize, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name={game.icon} size={Math.round(imageSize * 0.42)} color="#ffffff" />
              </LinearGradient>
            )}
            <Text style={styles.caption}>{game.title}</Text>
          </GlassSurface>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ROW_GAP,
  },
  card: {
    flex: 1,
  },
  cardContent: {
    padding: CARD_PADDING,
    alignItems: 'center',
  },
  caption: {
    marginTop: 8,
    color: COLORS.textPrimary,
    fontFamily: FONTS.medium,
    fontSize: 12,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
});
