import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import SaveElectricityDialog from './SaveElectricityDialog';
import WaterReminderDialog from './WaterReminderDialog';
import { COLORS, FONTS } from '../constants/theme';

const CONTENT_MAX_WIDTH = 640;
const CONTENT_HORIZONTAL_PADDING = 48;
const ROW_GAP = 12;
const CARD_PADDING = 10;
const COLUMNS = 3;

// Pads a short last row with invisible flex spacers (rather than
// stretching its tiles) so every card stays the same size regardless of
// how many cards there are — same approach as ServiceGrid.js.
function chunkIntoRows(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) {
    const row = items.slice(i, i + size);
    while (row.length < size) row.push(null);
    rows.push(row);
  }
  return rows;
}

export default function MorePage() {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, CONTENT_MAX_WIDTH) - CONTENT_HORIZONTAL_PADDING;
  const cardWidth = Math.floor((contentWidth - ROW_GAP * (COLUMNS - 1)) / COLUMNS);
  const imageSize = cardWidth - CARD_PADDING * 2;

  const [saveElectricityOpen, setSaveElectricityOpen] = useState(false);
  const [waterRemindersOpen, setWaterRemindersOpen] = useState(false);

  const cards = [
    {
      key: 'saveElectricity',
      caption: 'SAVE ELECTRICITY',
      icon: 'flash',
      iconColor: '#ffffff',
      gradient: [COLORS.mango, COLORS.saffron],
      onPress: () => setSaveElectricityOpen(true),
    },
    {
      key: 'waterReminders',
      caption: 'WATER REMINDERS',
      icon: 'water',
      iconColor: '#ffffff',
      gradient: ['#5CC8FF', '#0EA5E9'],
      onPress: () => setWaterRemindersOpen(true),
    },
  ];
  const rows = chunkIntoRows(cards, COLUMNS);

  return (
    <>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((card, index) =>
            card ? (
              <Pressable key={card.key} style={{ width: cardWidth }} onPress={card.onPress}>
                <GlassSurface style={styles.card} contentStyle={styles.cardContent} radius={20}>
                  <LinearGradient
                    colors={card.gradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={{
                      width: imageSize,
                      height: imageSize,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={card.icon} size={Math.round(imageSize * 0.42)} color={card.iconColor} />
                  </LinearGradient>
                  <Text style={styles.caption}>{card.caption}</Text>
                </GlassSurface>
              </Pressable>
            ) : (
              <View key={`spacer-${index}`} style={{ width: cardWidth }} />
            )
          )}
        </View>
      ))}

      <SaveElectricityDialog visible={saveElectricityOpen} onClose={() => setSaveElectricityOpen(false)} />

      <WaterReminderDialog visible={waterRemindersOpen} onClose={() => setWaterRemindersOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ROW_GAP,
    marginBottom: ROW_GAP,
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
