import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, Screen } from '@/components';
import { AvatarPicker } from '@/components/AvatarPicker';
import { HoldConfirm } from '@/components/InteractionFeedback';
import { OnboardingProgress } from '@/components/OnboardingProgress';
import { MotionPressable, MotionReveal } from '@/motion';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';

export default function Welcome() {
  const router = useRouter();
  const { theme: { colors, radius, spacing } } = useTheme();
  const avatar = useOnboardingStore((state) => state.draft.avatar) ?? 'hero';
  const inputMode = useOnboardingStore((state) => state.draft.inputMode) ?? 'manual';
  const update = useOnboardingStore((state) => state.update);

  return (
    <Screen scroll contentStyle={[styles.screen, { gap: spacing.xl }]}>
      <OnboardingProgress step="welcome" />

      <MotionReveal style={styles.hero}>
        <AvatarPicker value={avatar} onChange={(next) => update({ avatar: next })} />
        <AppText variant="title" style={styles.centered}>Meet Nemo.</AppText>
        <AppText variant="body" tone="muted" style={styles.centered}>
          Your calm, intelligent money companion.
        </AppText>
      </MotionReveal>

      {/* Choose onboarding method ONCE here — subsequent steps follow automatically */}
      <MotionReveal delay={80} style={{ gap: spacing.sm, alignItems: 'center' }}>
        <AppText variant="caption" tone="muted">How should we set up?</AppText>
        <View style={styles.modeRow}>
          <MotionPressable
            accessibilityRole="radio"
            accessibilityState={{ checked: inputMode === 'voice' }}
            onPress={() => update({ inputMode: 'voice' })}
            style={[
              styles.modePill,
              {
                borderRadius: radius.full,
                borderColor: inputMode === 'voice' ? colors.accent : colors.border,
                backgroundColor: inputMode === 'voice' ? colors.surfaceMuted : colors.surface,
              },
            ]}
          >
            <Feather name="mic" size={16} color={inputMode === 'voice' ? colors.accent : colors.textMuted} />
            <AppText variant="label" tone={inputMode === 'voice' ? 'accent' : 'default'}>Voice</AppText>
          </MotionPressable>

          <MotionPressable
            accessibilityRole="radio"
            accessibilityState={{ checked: inputMode === 'manual' }}
            onPress={() => update({ inputMode: 'manual' })}
            style={[
              styles.modePill,
              {
                borderRadius: radius.full,
                borderColor: inputMode === 'manual' ? colors.accent : colors.border,
                backgroundColor: inputMode === 'manual' ? colors.surfaceMuted : colors.surface,
              },
            ]}
          >
            <Feather name="edit-3" size={16} color={inputMode === 'manual' ? colors.accent : colors.textMuted} />
            <AppText variant="label" tone={inputMode === 'manual' ? 'accent' : 'default'}>Manual</AppText>
          </MotionPressable>
        </View>
      </MotionReveal>

      <View style={styles.ctaWrap}>
        <HoldConfirm
          destructive={false}
          label="Get started"
          onConfirm={() => router.push('/onboarding/profile')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { justifyContent: 'space-between', alignItems: 'center', paddingVertical: 28 },
  hero: { alignItems: 'center', gap: 10, width: '100%' },
  centered: { textAlign: 'center' },
  modeRow: { flexDirection: 'row', gap: 12, justifyContent: 'center' },
  modePill: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    minHeight: 48, paddingHorizontal: 24, borderWidth: 1.5,
  },
  ctaWrap: { alignItems: 'center', paddingTop: 8, width: '100%' },
});
