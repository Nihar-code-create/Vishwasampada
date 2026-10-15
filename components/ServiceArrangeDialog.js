import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import GlassSurface from './GlassSurface';
import FadingCoverImage from './FadingCoverImage';
import { COLORS, FONTS } from '../constants/theme';
import { reorderServices } from '../lib/services';

const ITEM_HEIGHT = 68;

function clamp(value, min, max) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

// One draggable row. `positions` is a shared id->index map for the whole
// list; dragging this row only ever mutates that shared value (reassigned,
// never patched in place, so useAnimatedStyle picks up the change) — nothing
// is committed to the server until the dialog's Save button is pressed.
function ArrangeRow({ service, index, count, positions, draggingId, onDragStateChange }) {
  const { id } = service;
  const startIndex = useSharedValue(index);
  const dragY = useSharedValue(0);

  const pan = Gesture.Pan()
    .onStart(() => {
      startIndex.value = positions.value[id];
      draggingId.value = id;
      runOnJS(onDragStateChange)(true);
    })
    .onUpdate((e) => {
      dragY.value = e.translationY;
      const rawIndex = (startIndex.value * ITEM_HEIGHT + e.translationY) / ITEM_HEIGHT;
      const newIndex = clamp(Math.round(rawIndex), 0, count - 1);
      const oldIndex = positions.value[id];
      if (newIndex !== oldIndex) {
        const updated = { ...positions.value };
        Object.keys(updated).forEach((key) => {
          if (key === id) return;
          const idx = updated[key];
          if (oldIndex < newIndex) {
            if (idx > oldIndex && idx <= newIndex) updated[key] = idx - 1;
          } else if (idx >= newIndex && idx < oldIndex) {
            updated[key] = idx + 1;
          }
        });
        updated[id] = newIndex;
        positions.value = updated;
      }
    })
    .onEnd(() => {
      dragY.value = withTiming(0, { duration: 150 });
      draggingId.value = null;
      runOnJS(onDragStateChange)(false);
    });

  const animatedStyle = useAnimatedStyle(() => {
    const isDragging = draggingId.value === id;
    const restTranslateY = positions.value[id] * ITEM_HEIGHT;
    return {
      transform: [
        {
          translateY: isDragging
            ? startIndex.value * ITEM_HEIGHT + dragY.value
            : withTiming(restTranslateY, { duration: 200 }),
        },
        { scale: withTiming(isDragging ? 1.03 : 1, { duration: 150 }) },
      ],
      zIndex: isDragging ? 10 : 1,
      shadowOpacity: isDragging ? 0.25 : 0,
    };
  });

  return (
    <Animated.View style={[styles.row, animatedStyle]}>
      <View style={styles.rowCard}>
        <FadingCoverImage uri={service.coverUrl} style={styles.rowCover} imageStyle={styles.rowCoverImage} />
        <Text style={styles.rowTitle} numberOfLines={2}>
          {service.title}
        </Text>
        <GestureDetector gesture={pan}>
          <View style={styles.handle} hitSlop={10}>
            <Ionicons name="reorder-three-outline" size={22} color="rgba(0,0,0,0.45)" />
          </View>
        </GestureDetector>
      </View>
    </Animated.View>
  );
}

// Mod-only. Drags services into a new order within one service_type
// section (see the "Arrange" button in ServicesPage). Nothing is written
// server-side until Save; Cancel/close just discards the local reorder.
export default function ServiceArrangeDialog({ visible, section, services, onClose, onSaved }) {
  const { height: windowHeight } = useWindowDimensions();
  const [orderedIds, setOrderedIds] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const positions = useSharedValue({});
  const draggingId = useSharedValue(null);

  useEffect(() => {
    if (!visible) return;
    const ids = services.map((s) => s.id);
    setOrderedIds(ids);
    positions.value = Object.fromEntries(ids.map((id, i) => [id, i]));
    setError('');
  }, [visible, services, positions]);

  if (!visible) return null;

  const byId = Object.fromEntries(services.map((s) => [s.id, s]));

  const handleSave = async () => {
    setSaving(true);
    setError('');
    const finalOrder = Object.entries(positions.value)
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => id);
    const { error: saveError } = await reorderServices(section.key, finalOrder);
    setSaving(false);
    if (saveError) {
      setError(saveError.message || 'Could not save the new order.');
      return;
    }
    onSaved(finalOrder.map((id) => byId[id]));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={styles.centerWrap} pointerEvents="box-none">
        <GlassSurface radius={24} style={styles.card} contentStyle={styles.cardContent}>
          <View style={styles.header}>
            <Text style={styles.title}>Arrange {section.label}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={20} color={COLORS.textPrimary} />
            </Pressable>
          </View>

          <Text style={styles.hint}>Drag the handle to reorder, then save.</Text>

          <ScrollView
            style={{ maxHeight: Math.round(windowHeight * 0.45) }}
            scrollEnabled={!dragging}
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.list, { height: orderedIds.length * ITEM_HEIGHT }]}>
              {orderedIds.map((id, index) => (
                <ArrangeRow
                  key={id}
                  service={byId[id]}
                  index={index}
                  count={orderedIds.length}
                  positions={positions}
                  draggingId={draggingId}
                  onDragStateChange={setDragging}
                />
              ))}
            </View>
          </ScrollView>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.footer}>
            <Pressable style={styles.saveButton} onPress={handleSave} disabled={saving || dragging}>
              <LinearGradient colors={COLORS.indicator} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.saveFill}>
                {saving ? <ActivityIndicator color="#1c1408" /> : <Text style={styles.saveText}>Save Order</Text>}
              </LinearGradient>
            </Pressable>
          </View>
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
    maxWidth: 400,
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
    marginBottom: 6,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  hint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(0,0,0,0.5)',
    marginBottom: 12,
  },
  list: {
    position: 'relative',
  },
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: ITEM_HEIGHT,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 4,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: ITEM_HEIGHT - 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  rowCover: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  rowCoverImage: {
    borderRadius: 8,
  },
  rowTitle: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  handle: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#b91c1c',
    marginTop: 10,
  },
  footer: {
    paddingTop: 14,
  },
  saveButton: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  saveFill: {
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1c1408',
  },
});
