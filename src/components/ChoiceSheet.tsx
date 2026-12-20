import { useState } from 'react';
import { View } from 'react-native';
import { MotionPressable } from '@/motion';
import { useTheme } from '@/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { MotionSheet } from './InteractionFeedback';

export function ChoiceSheet<Value extends string>({ label, value, choices, onChange, disabled = false }: {
  label: string; value: Value; choices: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void; disabled?: boolean;
}) {
  const { theme: { spacing, colors, radius } } = useTheme();
  const [open, setOpen] = useState(false);
  return <View style={{ gap: spacing.sm }}>
    <AppText variant="label">{label}</AppText>
    <AppButton label={choices.find(choice => choice.value === value)?.label ?? value} variant="secondary"
      accessibilityLabel={label + ', ' + value} accessibilityState={{ expanded: open }} disabled={disabled}
      onPress={() => setOpen(true)} />
    <MotionSheet visible={open} onClose={() => setOpen(false)} label={label}>
      <AppText variant="heading" accessibilityRole="header">{label}</AppText>
      {choices.map(choice => <MotionPressable key={choice.value} accessibilityRole="radio"
        accessibilityLabel={choice.label} accessibilityState={{ checked: value === choice.value }}
        onPress={() => { onChange(choice.value); setOpen(false); }}
        style={{ minHeight: spacing.control, justifyContent: 'center', paddingHorizontal: spacing.md,
          borderRadius: radius.control, backgroundColor: value === choice.value ? colors.surfaceMuted : colors.surface }}>
        <AppText tone={value === choice.value ? 'accent' : 'default'}>{choice.label}</AppText>
      </MotionPressable>)}
      <AppButton label="Cancel" variant="text" onPress={() => setOpen(false)} />
    </MotionSheet>
  </View>;
}
