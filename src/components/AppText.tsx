import { Text, type TextProps } from 'react-native';

import { useTheme, type TextVariant } from '@/theme';

type AppTextProps = TextProps & {
  variant?: TextVariant;
  tone?: 'default' | 'muted' | 'accent' | 'onAccent' | 'onCta' | 'success' | 'danger' | 'warning';
};

export function AppText({ variant = 'body', tone = 'default', style, ...props }: AppTextProps) {
  const { theme } = useTheme();
  const { colors, typography } = theme;
  const tones = {
    default: colors.text,
    muted: colors.textMuted,
    accent: colors.accent,
    onAccent: colors.onAccent,
    onCta: colors.onCta,
    success: colors.success,
    danger: colors.danger,
    warning: colors.warning,
  };

  return <Text {...props} style={[typography[variant], { color: tones[tone] }, style]} />;
}
