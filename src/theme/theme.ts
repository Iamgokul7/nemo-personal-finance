import { colors, type ThemeColors } from './colors';
import { radius } from './radius';
import { shadows } from './shadows';
import { spacing } from './spacing';
import { typography } from './typography';

export type ThemeMode = keyof typeof colors;

export type Theme = {
  readonly mode: ThemeMode;
  readonly colors: ThemeColors;
  readonly typography: typeof typography;
  readonly spacing: typeof spacing;
  readonly radius: typeof radius;
  readonly shadows: typeof shadows;
};

const shared = { typography, spacing, radius, shadows };

export const themes: Readonly<Record<ThemeMode, Theme>> = {
  light: { ...shared, mode: 'light', colors: colors.light },
  dark: { ...shared, mode: 'dark', colors: colors.dark },
};
