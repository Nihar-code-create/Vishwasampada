import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import FlowChartView from './FlowChartView';
import EditablePlanTitle from './EditablePlanTitle';
import { COLORS, FONTS } from '../constants/theme';
import { listLocalCareerPlans, renameLocalCareerPlan } from '../lib/careerPlannerStorage';

export default function CareerPlannerHistoryDialog({ visible, onClose }) {
  const [generations, setGenerations] = useState([]);
  const [error, setError] = useState('');
  const [openedId, setOpenedId] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setOpenedId(null);
    try {
      setGenerations(listLocalCareerPlans());
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load history.');
    }
  }, [visible]);

  if (!visible) return null;

  const opened = generations.find((g) => g.id === openedId) ?? null;

  const handleRename = (newTitle) => {
    const updated = renameLocalCareerPlan(opened.id, newTitle);
    if (!updated) return;
    setGenerations((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />

      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} intensity={100} overlayOpacity={1} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            {opened ? (
              <Pressable onPress={() => setOpenedId(null)} hitSlop={10}>
                <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
              </Pressable>
            ) : (
              <View style={{ width: 20 }} />
            )}
            <Text style={styles.title}>{opened ? 'Saved plan' : 'Career Planner history'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          {!error && opened && (
            <ScrollView showsVerticalScrollIndicator={false}>
              <EditablePlanTitle title={opened.title} onRename={handleRename} />
              <FlowChartView result={opened.result} />

              {Array.isArray(opened.result?.nodes) &&
                opened.result.nodes.some((n) => n.explanation || n.durationApprox || n.costApprox || n.tip) && (
                  <View style={styles.levelDetailsBox}>
                    <Text style={styles.sectionTitle}>Level details</Text>
                    {opened.result.nodes.map((node, i) => (
                      <View key={node.id ?? i} style={styles.levelDetailRow}>
                        <Text style={styles.levelDetailTitle}>
                          {i + 1}. {node.title}
                        </Text>
                        {!!node.explanation && <Text style={styles.levelDetailText}>{node.explanation}</Text>}
                        {!!node.durationApprox && <Text style={styles.levelDetailMeta}>⏱ {node.durationApprox}</Text>}
                        {!!node.costApprox && <Text style={styles.levelDetailMeta}>💰 {node.costApprox}</Text>}
                        {!!node.tip && <Text style={styles.levelDetailMeta}>💡 {node.tip}</Text>}
                      </View>
                    ))}
                  </View>
                )}

              {!!opened.result?.totalDurationApprox && (
                <Text style={styles.extraInfoText}>Estimated time to reach your Aim: {opened.result.totalDurationApprox}</Text>
              )}
              {!!opened.result?.totalCostApprox && (
                <Text style={styles.extraInfoText}>Estimated money needed: {opened.result.totalCostApprox}</Text>
              )}
              {Array.isArray(opened.result?.alternativePaths) && opened.result.alternativePaths.length > 0 && (
                <View style={styles.levelDetailsBox}>
                  <Text style={styles.sectionTitle}>Other ways to reach this goal</Text>
                  {opened.result.alternativePaths.map((path, i) => (
                    <View key={i} style={styles.bulletRow}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.levelDetailText}>{path}</Text>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          )}

          {!error && !opened && (
            <ScrollView style={styles.list}>
              {generations.length === 0 && <Text style={styles.emptyText}>No saved plans yet.</Text>}
              {generations.map((g) => (
                <Pressable key={g.id} style={styles.row} onPress={() => setOpenedId(g.id)}>
                  <Text style={styles.rowAim}>{g.title || 'Career plan'}</Text>
                  <Text style={styles.rowDate}>{new Date(g.createdAt).toLocaleDateString()}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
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
    marginBottom: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
  },
  emptyText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: 'rgba(0,0,0,0.5)',
    textAlign: 'center',
    paddingVertical: 20,
  },
  list: {
    maxHeight: 360,
  },
  row: {
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  rowAim: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  rowDate: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(0,0,0,0.45)',
    marginTop: 2,
  },
  levelDetailsBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  levelDetailRow: {
    marginBottom: 10,
  },
  levelDetailTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  levelDetailText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginBottom: 2,
  },
  levelDetailMeta: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: 'rgba(0,0,0,0.6)',
  },
  extraInfoText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: COLORS.textPrimary,
    marginTop: 10,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 6,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 6,
    backgroundColor: COLORS.textAccent,
  },
});
