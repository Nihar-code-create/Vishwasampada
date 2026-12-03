import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';
import { CAREER_PLANNER_MODELS } from '../constants/careerPlannerModels';

const COLUMN_WIDTH = 92;
const FEATURE_WIDTH = 190;

// `cost` rows show plain text in every column instead of a check/cross;
// every other row is a boolean per model. Order here is exactly the order
// shown in the table.
const ROWS = [
  { label: 'Cost per flow chart', cost: CAREER_PLANNER_MODELS.map((m) => `${m.cost} credits`) },
  { label: 'Gives a career plan flow chart', values: [true, true, true] },
  { label: 'Shows levels to reach your Aim', values: [true, true, true] },
  { label: 'Steps for short-term goals alongside your Aim', values: [false, true, true] },
  { label: 'Brief explanation for each level', values: [false, true, true] },
  { label: 'How long it would take to reach your Aim', values: [false, true, true] },
  { label: 'How long it would take to complete each level', values: [false, false, true] },
  { label: 'Approx. money needed to complete your Aim', values: [false, false, true] },
  { label: 'Approx. money needed for each level', values: [false, false, true] },
  { label: 'Different ways to reach the same goal', values: [false, false, true] },
  { label: 'Better tips at each level', values: [false, false, true] },
];

const MODEL_LABELS = CAREER_PLANNER_MODELS.map((m) => m.label);

export default function CompareModelsDialog({ visible, onClose }) {
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Compare models</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.scrollHint}>Scroll sideways to see all models</Text>

          <ScrollView horizontal showsHorizontalScrollIndicator>
            <View>
              <View style={styles.row}>
                <View style={[styles.cell, styles.featureCell]}>
                  <Text style={styles.headCellText}>Features</Text>
                </View>
                {MODEL_LABELS.map((label) => (
                  <View key={label} style={[styles.cell, styles.columnCell]}>
                    <Text style={styles.headCellText}>{label}</Text>
                  </View>
                ))}
              </View>

              <ScrollView style={styles.bodyScroll}>
                {ROWS.map((row, index) => (
                  <View key={row.label} style={[styles.row, index % 2 === 1 && styles.rowAlt]}>
                    <View style={[styles.cell, styles.featureCell]}>
                      <Text style={styles.featureText}>{row.label}</Text>
                    </View>
                    {row.cost
                      ? row.cost.map((text, i) => (
                          <View key={i} style={[styles.cell, styles.columnCell]}>
                            <Text style={styles.costText}>{text}</Text>
                          </View>
                        ))
                      : row.values.map((checked, i) => (
                          <View key={i} style={[styles.cell, styles.columnCell]}>
                            <Ionicons
                              name={checked ? 'checkmark-circle' : 'close-circle'}
                              size={18}
                              color={checked ? COLORS.jade : COLORS.crimson}
                            />
                          </View>
                        ))}
                  </View>
                ))}
              </ScrollView>
            </View>
          </ScrollView>
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '82%',
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 18,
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
  scrollHint: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
    textAlign: 'center',
    marginBottom: 8,
  },
  bodyScroll: {
    maxHeight: 400,
  },
  row: {
    flexDirection: 'row',
  },
  rowAlt: {
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  cell: {
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  featureCell: {
    width: FEATURE_WIDTH,
    alignItems: 'flex-start',
  },
  columnCell: {
    width: COLUMN_WIDTH,
  },
  headCellText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  featureText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  costText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
});
