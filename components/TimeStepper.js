import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../constants/theme';

const MINUTE_STEP = 15;

function to12Hour(hour24) {
  const period = hour24 >= 12 ? 'PM' : 'AM';
  let hour12 = hour24 % 12;
  if (hour12 === 0) hour12 = 12;
  return { hour12, period };
}

function to24Hour(hour12, period) {
  let hour24 = hour12 % 12;
  if (period === 'PM') hour24 += 12;
  return hour24;
}

// A plain +/- stepper for hour/minute/AM-PM — no new date-picker dependency,
// same custom-built-numeric-UI approach as DailyLimitPicker.
export default function TimeStepper({ label, hour, minute, onChange }) {
  const { hour12, period } = to12Hour(hour);

  const stepHour = (delta) => {
    const nextHour12 = ((hour12 - 1 + delta + 12) % 12) + 1;
    onChange({ hour: to24Hour(nextHour12, period), minute });
  };

  const stepMinute = (delta) => {
    const nextMinute = (((minute + delta * MINUTE_STEP) % 60) + 60) % 60;
    onChange({ hour, minute: nextMinute });
  };

  const togglePeriod = () => {
    const nextPeriod = period === 'AM' ? 'PM' : 'AM';
    onChange({ hour: to24Hour(hour12, nextPeriod), minute });
  };

  return (
    <View style={styles.wrap}>
      {!!label && <Text style={styles.label}>{label}</Text>}
      <View style={styles.row}>
        <View style={styles.unit}>
          <Pressable style={styles.arrow} onPress={() => stepHour(1)} hitSlop={8}>
            <Ionicons name="chevron-up" size={16} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.value}>{String(hour12).padStart(2, '0')}</Text>
          <Pressable style={styles.arrow} onPress={() => stepHour(-1)} hitSlop={8}>
            <Ionicons name="chevron-down" size={16} color={COLORS.textPrimary} />
          </Pressable>
        </View>

        <Text style={styles.colon}>:</Text>

        <View style={styles.unit}>
          <Pressable style={styles.arrow} onPress={() => stepMinute(1)} hitSlop={8}>
            <Ionicons name="chevron-up" size={16} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.value}>{String(minute).padStart(2, '0')}</Text>
          <Pressable style={styles.arrow} onPress={() => stepMinute(-1)} hitSlop={8}>
            <Ionicons name="chevron-down" size={16} color={COLORS.textPrimary} />
          </Pressable>
        </View>

        <Pressable style={styles.periodPill} onPress={togglePeriod} hitSlop={8}>
          <Text style={styles.periodText}>{period}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: 'rgba(0,0,0,0.5)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unit: {
    alignItems: 'center',
    width: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.06)',
    paddingVertical: 4,
  },
  arrow: {
    paddingVertical: 4,
  },
  value: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  colon: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  periodPill: {
    marginLeft: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.textAccent,
  },
  periodText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#1c1408',
  },
});
