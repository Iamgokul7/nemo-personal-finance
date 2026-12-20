import { Feather } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, StyleSheet, type PressableProps } from 'react-native';

import { LoadingShimmer, MotionPressable, SuccessMark, useMotionValue, useReducedMotion } from '@/motion';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

type AppButtonProps = Omit<PressableProps, 'children' | 'disabled'> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'text';
  disabled?: boolean;
  loading?: boolean;
  success?: boolean;
  leading?: ReactNode;
  compact?: boolean;
};

export function AppButton({
  label,
  variant = 'primary',
  disabled = false,
  loading = false,
  success = false,
  style,
  compact = false,
  accessibilityLabel = label,
  accessibilityRole = 'button',
  accessibilityState,
  leading,
  ...props
}: AppButtonProps) {
  const { theme } = useTheme();
  const { colors, radius, spacing } = theme;
  const reduceMotion = useReducedMotion();
  const unavailable = disabled || loading;
  const isPrimary = variant === 'primary';
  const layout = typeof style === 'function' ? undefined : StyleSheet.flatten(style);
  const tone = isPrimary ? 'onCta' : variant === 'text' ? 'accent' : 'default';
  const [confirmed, setConfirmed] = useState(false);
  const [pressed, setPressed] = useState(false);
  const squash = useMotionValue(pressed && !unavailable ? 1 : 0, 120);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setConfirmed(Boolean(success)));
    const timer = setTimeout(() => setConfirmed(false), 900);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [success]);

  return (
    <MotionPressable
      {...props}
      onPressIn={(event) => { setPressed(true); props.onPressIn?.(event); }}
      onPressOut={(event) => { setPressed(false); props.onPressOut?.(event); }}
      containerStyle={{ alignSelf: layout?.alignSelf ?? (compact ? 'center' : undefined), flex: layout?.flex }}
      highlightColor={isPrimary && !unavailable ? colors.onCta : undefined}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ ...accessibilityState, disabled: unavailable, busy: loading }}
      disabled={unavailable}
      style={(state) => [
        styles.button,
        {
          minHeight: compact ? 42 : spacing.control,
          gap: spacing.sm,
          paddingHorizontal: compact ? spacing.lg : spacing.xl,
          paddingVertical: compact ? spacing.xs + 2 : spacing.sm,
          borderRadius: radius.full,
          backgroundColor: isPrimary ? colors.cta : variant === 'secondary' ? colors.surfaceMuted : colors.transparent,
          borderColor: variant === 'secondary' ? colors.controlBorder : colors.transparent,
          borderWidth: variant === 'secondary' ? 1 : 0,
        },
        state.pressed && styles.pressed,
        disabled && styles.disabled,
        typeof style === 'function' ? style(state) : style,
      ]}
    >
      <Animated.View style={[styles.innerRow, {
        gap: spacing.xs + 2,
        transform: [
          { scaleX: squash.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) },
          { scaleY: squash.interpolate({ inputRange: [0, 1], outputRange: [1, 0.93] }) },
        ],
      }]}>
        {loading && <LoadingShimmer color={isPrimary ? colors.onCta : colors.accent} />}
        {loading && !reduceMotion
          ? <ActivityIndicator accessible={false} size="small" color={isPrimary ? colors.onCta : colors.accent} />
          : confirmed ? <SuccessMark color={isPrimary ? colors.onCta : colors.accent} /> : null}
        {!loading && !confirmed && leading}
        <AppText variant="label" tone={tone} style={styles.label}>
          {loading ? 'Working…' : confirmed ? 'Done' : label}
        </AppText>
      </Animated.View>
    </MotionPressable>
  );
}

/**
 * Circular pill back-arrow icon button replacing literal "Back" text links app-wide.
 */
export function BackArrowButton({
  onPress,
  disabled = false,
  accessibilityLabel = 'Go back',
}: {
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { theme: { colors, radius } } = useTheme();
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 44,
        height: 44,
        borderRadius: radius.full,
        backgroundColor: colors.surfaceMuted,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Feather name="arrow-left" size={20} color={colors.text} />
    </MotionPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  innerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flexShrink: 1, textAlign: 'center', fontFamily: 'Inter_600SemiBold' },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.48 },
});
