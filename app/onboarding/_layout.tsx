import { Stack } from 'expo-router';

import { useTheme } from '@/theme';
import { useReducedMotion } from '@/motion';

export default function OnboardingLayout() {
  const { theme } = useTheme();
  const reduce = useReducedMotion();
  return <Stack screenOptions={{ headerShown: false, animation: reduce ? 'none' : 'slide_from_right',
    animationDuration: 320,
    contentStyle: { backgroundColor: theme.colors.background } }} />;
}
