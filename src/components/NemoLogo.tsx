import { Image, View } from 'react-native';

import { brand } from '@/theme/brand';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export const nemoMark = require('../../assets/images/nemo-loading-logo.png');

type LogoProps = {
  size?: number;
  variant?: 'icon' | 'wordmark' | 'full';
  onBlack?: boolean;
  accent?: boolean;
  onLoad?: () => void;
};

export function NemoLogo({ size = 64, variant = 'icon', onBlack = false, accent = false, onLoad }: LogoProps) {
  const { theme } = useTheme();
  const textColor = onBlack ? brand.white : undefined;

  return (
    <View accessible accessibilityLabel="Nemo Personal Finance"
      style={{ alignItems: 'center', gap: theme.spacing.xs }}>
      <Image source={nemoMark} onLoad={onLoad} resizeMode="contain"
        style={{ width: size, height: size }} />
      {variant !== 'icon' && (
        <AppText variant="title" tone={accent && !onBlack ? 'accent' : 'default'}
          style={accent && !onBlack ? { color: theme.colors.accent } : textColor ? { color: textColor } : undefined}>Nemo</AppText>
      )}
      {variant === 'full' && <AppText variant="caption" style={textColor ? { color: textColor } : undefined}>Personal Finance</AppText>}
    </View>
  );
}
