import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';
import { AnimatedFill } from '@/motion';

type ProgressBarProps = {
  progress: number;
  accessibilityLabel: string;
};

export function ProgressBar({ progress, accessibilityLabel }: ProgressBarProps) {
  const { theme } = useTheme();
  const bounded = Number.isFinite(progress) ? Math.max(0, Math.min(progress, 1)) : 0;
  const percent = Math.round(bounded * 100);
  const track = { height: theme.spacing.sm, borderRadius: theme.radius.full };

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[styles.track, track, { backgroundColor: theme.colors.surfaceMuted, borderColor: theme.colors.controlBorder }]}
    >
      <AnimatedFill fraction={bounded} color={theme.colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { overflow: 'hidden', borderWidth: 1 },
});
