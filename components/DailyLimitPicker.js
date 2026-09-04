import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GlassSurface from './GlassSurface';
import { COLORS, FONTS } from '../constants/theme';

const LIMIT_OPTIONS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720];

function formatMinutes(mins) {
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export default function DailyLimitPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable style={styles.pill} onPress={() => setOpen(true)}>
        <Text style={styles.pillText}>{formatMinutes(value)}</Text>
        <Ionicons name="chevron-down" size={14} color="rgba(0,0,0,0.5)" />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={styles.centerWrap} pointerEvents="box-none">
            <GlassSurface
              radius={18}
              intensity={100}
              overlayOpacity={1}
              style={styles.card}
              contentStyle={styles.cardContent}
            >
              <Text style={styles.title}>Daily Limit</Text>
              <ScrollView style={styles.list}>
                {LIMIT_OPTIONS.map((mins) => (
                  <Pressable
                    key={mins}
                    style={styles.option}
                    onPress={() => {
                      onChange(mins);
                      setOpen(false);
                    }}
                  >
                    <Text style={[styles.optionText, mins === value && styles.optionTextActive]}>
                      {formatMinutes(mins)}
                    </Text>
                    {mins === value && <Ionicons name="checkmark" size={16} color={COLORS.textAccent} />}
                  </Pressable>
                ))}
              </ScrollView>
            </GlassSurface>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  pillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  card: {
    width: '100%',
    maxWidth: 260,
    backgroundColor: '#ffffff',
  },
  cardContent: {
    padding: 16,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  list: {
    maxHeight: 260,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  optionText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  optionTextActive: {
    color: COLORS.textAccent,
    fontFamily: FONTS.bold,
  },
});
