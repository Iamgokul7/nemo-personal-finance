import { Animated, StyleSheet, type ViewProps } from 'react-native';

import { useTheme } from '@/theme';
import { useEntrance } from '@/motion';

type AppCardProps = ViewProps & {
  elevated?: boolean;
  revealDelay?: number;
};

export function AppCard({ children, elevated = false, revealDelay = 0, style, ...props }: AppCardProps) {
  const { theme } = useTheme();
  const { colors, radius, shadows, spacing } = theme;
  const entrance = useEntrance(revealDelay);

  return (
    <Animated.View
      {...props}
      style={[
        {
          backgroundColor: colors.surface,
          borderRadius: radius.card,
          padding: spacing.xl,
          gap: spacing.lg,
        },
        elevated ? shadows.floating : [styles.outline, { borderColor: colors.border }],
        style, entrance,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outline: { borderWidth: 1 },
});
