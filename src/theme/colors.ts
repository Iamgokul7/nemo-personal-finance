const lightColors = {
  background: '#F6F7FA',
  surface: '#FFFFFF',
  navigationSurface: '#FFFFFFF5',
  surfaceMuted: '#ECEEF4',
  text: '#0F172A',
  textMuted: '#475569',
  border: '#D8DEE9',
  controlBorder: '#7A8499',
  accent: '#4F46E5',
  onAccent: '#FFFFFF',
  cta: '#0F172A',
  onCta: '#FFFFFF',
  success: '#16A34A',
  danger: '#B91C1C',
  warning: '#9A4A00',
  transparent: 'transparent',
} as const;

export type ThemeColors = { readonly [Role in keyof typeof lightColors]: string };

const darkColors = {
  background: '#0A0B0F',
  surface: '#14161D',
  navigationSurface: '#14161DF5',
  surfaceMuted: '#1E212B',
  text: '#F8FAFC',
  textMuted: '#9BA7BE',
  border: '#262A36',
  controlBorder: '#6B748C',
  accent: '#7A82FF',
  onAccent: '#0A0B0F',
  cta: '#F8FAFC',
  onCta: '#0A0B0F',
  success: '#22C55E',
  danger: '#F87171',
  warning: '#F59E0B',
  transparent: 'transparent',
} as const satisfies ThemeColors;

export const colors = { light: lightColors, dark: darkColors } as const;
