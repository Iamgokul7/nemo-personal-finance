import { type ReactNode } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';

export function GlassTrack({ children }: { children: ReactNode }) {
  const { theme: { colors } } = useTheme();
  return <View style={{ height: 18, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.surfaceMuted }}>
    <View style={{ flex: 1, justifyContent: 'center' }}>{children}</View>
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
      borderRadius: 9, borderWidth: 1, borderTopColor: 'rgba(255,255,255,0.32)',
      borderLeftColor: 'rgba(255,255,255,0.15)', borderBottomColor: 'rgba(0,0,0,0.20)',
      borderRightColor: 'rgba(0,0,0,0.12)' }} />
    <View pointerEvents="none" style={{ position: 'absolute', top: 2, left: 8, right: 8, height: 2,
      borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.15)' }} />
  </View>;
}
