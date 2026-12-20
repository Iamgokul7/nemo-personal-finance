import type { TextStyle } from 'react-native';

export type TextVariant = 'title' | 'heading' | 'body' | 'caption' | 'label';

export const systemTypography = {
  title: { fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.25 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  caption: { fontSize: 13, lineHeight: 19, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
} as const satisfies Record<TextVariant, TextStyle>;

export const typography: Readonly<Record<TextVariant, TextStyle>> = {
  title: { fontSize: 32, lineHeight: 38, fontFamily: 'Inter_600SemiBold', letterSpacing: -0.8 },
  heading: { fontSize: 20, lineHeight: 26, fontFamily: 'Inter_600SemiBold', letterSpacing: -0.25 },
  body: { fontSize: 16, lineHeight: 24, fontFamily: 'Inter_400Regular' },
  caption: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_500Medium' },
  label: { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium' },
};
