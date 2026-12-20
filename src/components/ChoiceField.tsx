import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { MotionPressable } from '@/motion';
import { Feather } from '@expo/vector-icons';

type ChoiceFieldProps<Value extends string> = {
  label: string;
  value: Value | undefined;
  choices: readonly { value: Value; label: string }[];
  onChange: (value: Value, origin?: { x: number; y: number }) => void;
  disabled?: boolean;
};

export function ChoiceField<Value extends string>({ label, value, choices, onChange, disabled = false }: ChoiceFieldProps<Value>) {
  const { theme: { colors, spacing } } = useTheme();

  return (
    <View style={{ gap: spacing.sm, alignItems: 'center' }}>
      <AppText variant="label" style={{ textAlign: 'center' }}>{label}</AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.choices, { gap: spacing.sm }]}>
        {choices.map((choice) => {
          const selected = value === choice.value;
          return (
            <MotionPressable
              key={choice.value}
              accessibilityRole="radio"
              accessibilityLabel={`${label}: ${choice.label}`}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={event => onChange(choice.value, { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
              style={({ pressed }) => [
                styles.choice,
                {
                  minHeight: spacing.control,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                  borderRadius: 24,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.xs,
                  backgroundColor: selected || pressed ? colors.surfaceMuted : colors.surface,
                  borderColor: selected ? colors.accent : colors.controlBorder,
                },
              ]}
            >
              {(choice.value === 'light' || choice.value === 'dark') && <Feather
                name={choice.value === 'light' ? 'sun' : 'moon'} size={16} color={selected ? colors.accent : colors.textMuted} />}
              <AppText variant="label" tone={selected ? 'accent' : 'default'}>{choice.label}</AppText>
            </MotionPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  choice: { justifyContent: 'center', borderWidth: 1 },
});
