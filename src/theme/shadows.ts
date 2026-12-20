import type { ViewStyle } from 'react-native';

export const shadows = {
  floating: { boxShadow: '0px 2px 8px rgba(0, 0, 0, 0.08)' },
} as const satisfies Record<string, ViewStyle>;
