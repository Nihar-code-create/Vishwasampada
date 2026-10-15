import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

const LIMIT_OPTIONS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720];
const MAX_CUSTOM_MINUTES = 1440;

function formatMinutes(mins) {
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

// Renders its dropdown inline (absolutely positioned under the pill) rather
// than in a separate Modal — this is always used from inside StrictModeDialog,
// which already owns a Modal, and Android does not reliably deliver touches
// to a second Modal stacked on top of a first one. `open`/`onToggle` are
// controlled by the parent so only one row's dropdown is open at a time.
export default function DailyLimitPicker({ value, restricted, open, onToggle, onChange, onRestrict }) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');

  const closeCustom = () => {
    setCustomOpen(false);
    setCustomText('');
  };

  const submitCustom = () => {
    const minutes = parseInt(customText, 10);
    if (!Number.isFinite(minutes) || minutes <= 0) return;
    onChange(Math.min(minutes, MAX_CUSTOM_MINUTES));
    closeCustom();
  };

  if (restricted) {
    return (
      <View style={[styles.pill, styles.pillBlocked]}>
        <Ionicons name="lock-closed" size={12} color="#b91c1c" />
        <Text style={styles.pillBlockedText}>Blocked</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        style={styles.pill}
        onPress={() => {
          closeCustom();
          onToggle();
        }}
      >
        <Text style={styles.pillText}>{formatMinutes(value)}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color="rgba(0,0,0,0.5)" />
      </Pressable>

      {open && (
        <View style={styles.dropdown}>
          <ScrollView style={styles.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {LIMIT_OPTIONS.map((mins) => (
              <Pressable
                key={mins}
                style={styles.option}
                onPress={() => onChange(mins)}
              >
                <Text style={[styles.optionText, mins === value && styles.optionTextActive]}>
                  {formatMinutes(mins)}
                </Text>
                {mins === value && <Ionicons name="checkmark" size={14} color={COLORS.textAccent} />}
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.divider} />

          {customOpen ? (
            <View style={styles.customRow}>
              <TextInput
                style={styles.customInput}
                placeholder="Minutes"
                placeholderTextColor="rgba(0,0,0,0.4)"
                keyboardType="number-pad"
                value={customText}
                onChangeText={setCustomText}
                onSubmitEditing={submitCustom}
                autoFocus
              />
              <Pressable style={styles.customConfirm} onPress={submitCustom} hitSlop={8}>
                <Ionicons name="checkmark" size={16} color={COLORS.textAccent} />
              </Pressable>
            </View>
          ) : (
            <Pressable style={styles.option} onPress={() => setCustomOpen(true)}>
              <Text style={styles.optionText}>Custom…</Text>
              <Ionicons name="create-outline" size={14} color="rgba(0,0,0,0.4)" />
            </Pressable>
          )}

          <View style={styles.divider} />

          <Pressable
            style={styles.option}
            onPress={() => {
              closeCustom();
              onRestrict();
            }}
          >
            <Text style={styles.restrictText}>Restrict from Opening</Text>
            <Ionicons name="lock-closed-outline" size={14} color="#b91c1c" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
  },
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
  pillBlocked: {
    backgroundColor: 'rgba(185,28,28,0.1)',
  },
  pillBlockedText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#b91c1c',
  },
  dropdown: {
    position: 'absolute',
    top: '100%',
    right: 0,
    marginTop: 4,
    width: 170,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.14)',
    overflow: 'hidden',
    zIndex: 20,
    elevation: 20,
  },
  list: {
    maxHeight: 190,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  optionText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  optionTextActive: {
    color: COLORS.textAccent,
    fontFamily: FONTS.bold,
  },
  restrictText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#b91c1c',
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  customInput: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingHorizontal: 10,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  customConfirm: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
});
