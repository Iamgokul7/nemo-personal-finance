import { View } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './AppText';

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  centered?: boolean;
};

export function SectionHeader({ title, subtitle, centered = false }: SectionHeaderProps) {
  const { theme } = useTheme();
  const align = centered ? ({ textAlign: 'center' } as const) : undefined;

  return (
    <View style={{ gap: theme.spacing.xs, alignItems: centered ? 'center' : undefined }}>
      <AppText variant="heading" accessibilityRole="header" style={align}>{title}</AppText>
      {subtitle && <AppText tone="muted" style={align}>{subtitle}</AppText>}
    </View>
  );
}
