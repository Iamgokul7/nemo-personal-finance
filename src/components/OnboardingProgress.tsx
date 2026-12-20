import { Animated, View } from 'react-native';
import { useMotionValue } from '@/motion';
import { useTheme } from '@/theme';
import { steps, type Step } from '@/onboarding/model';

export function OnboardingProgress({ step }: { step: Step }) {
  const { theme: { colors } } = useTheme();
  const active = steps.indexOf(step);
  return <View accessible accessibilityRole="progressbar"
    accessibilityLabel={'Step ' + (active + 1) + ' of ' + steps.length + ', ' + step}
    accessibilityValue={{ min: 1, max: steps.length, now: active + 1 }}
    style={{ height: 38, flexDirection: 'row', justifyContent: 'center', gap: 12 }}>
    {steps.map((name, index) => <ProgressDot key={name} index={index} active={active} colors={colors} />)}
  </View>;
}

function ProgressDot({ index, active, colors }: { index: number; active: number; colors: ReturnType<typeof useTheme>['theme']['colors'] }) {
  const scale = useMotionValue(index === active ? 1 : 0);
  const completed = useMotionValue(index < active ? 1 : 0);
  return <View style={{ marginTop: Math.abs(index - 3) ** 2 * 2 }}>
    <Animated.View style={{ position: 'absolute', left: -4, top: -4, width: 24, height: 24,
      borderRadius: 12, borderWidth: 2, borderColor: colors.accent, opacity: scale,
      transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }} />
    <Animated.View style={{
      width: 16, height: 16, borderRadius: 8,
      borderWidth: 2,
      borderColor: colors.accent,
      backgroundColor: colors.surfaceMuted,
      opacity: index <= active ? 1 : 0.65,
      transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.15] }) }],
    }}><Animated.View style={{ flex: 1, borderRadius: 6, backgroundColor: colors.accent, opacity: completed }} /></Animated.View>
  </View>;
}
