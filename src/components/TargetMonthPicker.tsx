import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { compareTargetMonths, formatTargetMonth, formatTargetMonthLabel, getCurrentTargetMonth, parseTargetMonth } from '@/onboarding/targetMonth';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { MotionSheet } from './InteractionFeedback';
import { MotionPressable, Expandable } from '@/motion';

export function TargetMonthPicker({ value, onChange, error, day, onDayChange }: { value: string; onChange: (value: string) => void; error?: string; day?: number; onDayChange?: (day: number | undefined) => void }) {
  const { theme: { colors, spacing, radius } } = useTheme();
  const today = getCurrentTargetMonth();
  const selected = parseTargetMonth(value);
  const [year, setYear] = useState(selected?.year ?? today.year);
  const [open, setOpen] = useState(false);
  const [daysOpen, setDaysOpen] = useState(false);
  return <View style={{ gap: spacing.sm }}>
    <AppText variant="label">Target month</AppText>
    <Pressable accessibilityRole="button" accessibilityLabel="Choose target month and year" accessibilityState={{ expanded: open }}
      onPress={() => { setYear(selected?.year ?? today.year); setOpen(!open); }} style={[styles.control, { borderColor: error ? colors.danger : colors.controlBorder, borderRadius: radius.control }]}>
      <AppText>{selected ? formatTargetMonthLabel(selected) : 'Choose month and year'}</AppText>
      <Feather name="calendar" size={20} color={colors.textMuted} />
    </Pressable>
    <MotionSheet visible={open} onClose={() => setOpen(false)} label="Choose target month and year">
      <AppText variant="heading" accessibilityRole="header">Choose target month</AppText>
      <View style={styles.control}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous year" disabled={year <= today.year}
          onPress={() => setYear(y => Math.max(today.year, y - 1))} style={styles.arrow}>
          <Feather name="chevron-left" size={22} color={year <= today.year ? colors.textMuted : colors.text} />
        </Pressable>
        <AppText variant="heading">{year}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="Next year" disabled={year >= 9999}
          onPress={() => setYear(y => Math.min(9999, y + 1))} style={styles.arrow}>
          <Feather name="chevron-right" size={22} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.grid}>{Array.from({ length: 12 }, (_, i) => {
        const month = { year, month: i + 1 };
        const disabled = compareTargetMonths(month, today) < 0;
        const active = !!selected && compareTargetMonths(month, selected) === 0;
        const label = formatTargetMonthLabel(month);
        return <MotionPressable key={i} containerStyle={styles.monthContainer} accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ selected: active, disabled }} disabled={disabled}
          onPress={() => { onChange(formatTargetMonth(month)); onDayChange?.(undefined); setOpen(false); }}
          style={[styles.month, { backgroundColor: active ? colors.accent : colors.surfaceMuted, borderRadius: radius.control, opacity: disabled ? 0.4 : 1 }]}>
          <AppText variant="label" tone={active ? 'onAccent' : 'default'}>{label.split(' ')[0].slice(0, 3)}{active ? ' ✓' : ''}</AppText>
        </MotionPressable>;
      })}</View>
      <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.arrow}><AppText tone="accent">Cancel</AppText></Pressable>
    </MotionSheet>
    {selected && onDayChange && <View style={{ gap: spacing.sm }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: daysOpen }} onPress={() => setDaysOpen(!daysOpen)}
        style={styles.control}>
        <AppText variant="label">Target day {day ? '(selected: ' + day + ')' : '(optional)'}</AppText>
        <Feather name={daysOpen ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </Pressable>
      <Expandable expanded={daysOpen}>
      <View style={styles.grid}>{Array.from({ length: new Date(selected.year, selected.month, 0).getDate() }, (_, i) => {
        const date = new Date(selected.year, selected.month - 1, i + 1);
        const now = new Date(); now.setHours(0, 0, 0, 0);
        const disabled = date < now;
        return <Pressable key={i} accessibilityRole="button" accessibilityLabel={formatTargetMonthLabel(selected) + ', day ' + (i + 1)}
          accessibilityState={{ selected: day === i + 1, disabled }} disabled={disabled}
          onPress={() => { onDayChange(i + 1); setDaysOpen(false); }} style={[styles.day, { backgroundColor: day === i + 1 ? colors.accent : colors.surfaceMuted, opacity: disabled ? 0.4 : 1 }]}>
          <AppText tone={day === i + 1 ? 'onAccent' : 'default'}>{i + 1}</AppText>
        </Pressable>;
      })}</View>
      {day !== undefined && <Pressable onPress={() => { onDayChange(undefined); setDaysOpen(false); }} accessibilityRole="button"><AppText tone="accent">Clear day</AppText></Pressable>}
      </Expandable>
    </View>}
    <AppText variant="caption" tone={error ? 'danger' : 'muted'} accessibilityLiveRegion="polite">{error ?? 'Choose this month or a future month.'}</AppText>
  </View>;
}
const styles = StyleSheet.create({
  control: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  arrow: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  day: { width: '12%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  monthContainer: { width: '30%' },
  month: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
