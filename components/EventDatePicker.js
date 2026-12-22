import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function daysInMonth(month, year) {
  return new Date(year, month + 1, 0).getDate();
}

// Same day/month-stepper + digit-filtered year input as BirthdayDatePicker
// — cloned rather than reused so Events code isn't importing something
// literally named "Birthday". No native calendar dependency, matching the
// rest of the app's no-new-date-picker-library convention.
export default function EventDatePicker({ day, month, year, onChange }) {
  const clampDay = (d, m, y) => Math.min(d, daysInMonth(m, y));

  const stepDay = (delta) => {
    const max = daysInMonth(month, year);
    const next = ((day - 1 + delta + max) % max) + 1;
    onChange({ day: next, month, year });
  };

  const stepMonth = (delta) => {
    const next = ((month + delta) % 12 + 12) % 12;
    onChange({ day: clampDay(day, next, year), month: next, year });
  };

  const setYear = (text) => {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 4);
    const next = digits ? parseInt(digits, 10) : 0;
    onChange({ day: clampDay(day, month, next || year), month, year: digits ? next : 0 });
  };

  return (
    <View style={styles.row}>
      <View style={styles.unit}>
        <Pressable style={styles.arrow} onPress={() => stepDay(1)} hitSlop={8}>
          <Ionicons name="chevron-up" size={16} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.value}>{String(day).padStart(2, '0')}</Text>
        <Pressable style={styles.arrow} onPress={() => stepDay(-1)} hitSlop={8}>
          <Ionicons name="chevron-down" size={16} color={COLORS.textPrimary} />
        </Pressable>
      </View>

      <View style={[styles.unit, styles.monthUnit]}>
        <Pressable style={styles.arrow} onPress={() => stepMonth(1)} hitSlop={8}>
          <Ionicons name="chevron-up" size={16} color={COLORS.textPrimary} />
        </Pressable>
        <Text style={styles.value}>{MONTHS[month].slice(0, 3)}</Text>
        <Pressable style={styles.arrow} onPress={() => stepMonth(-1)} hitSlop={8}>
          <Ionicons name="chevron-down" size={16} color={COLORS.textPrimary} />
        </Pressable>
      </View>

      <TextInput
        style={styles.yearInput}
        value={year ? String(year) : ''}
        onChangeText={setYear}
        placeholder="YYYY"
        placeholderTextColor="rgba(255,255,255,0.3)"
        keyboardType="number-pad"
        maxLength={4}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  unit: {
    alignItems: 'center',
    width: 48,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    paddingVertical: 4,
  },
  monthUnit: {
    width: 56,
  },
  arrow: {
    paddingVertical: 4,
  },
  value: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  yearInput: {
    width: 72,
    height: 48,
    borderRadius: 12,
    backgroundColor: COLORS.glassTop,
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
});
