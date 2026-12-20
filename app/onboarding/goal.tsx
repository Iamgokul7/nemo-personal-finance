import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { AmountInput, AppButton, AppInput, AppText, TargetMonthPicker } from '@/components';
import { GoalRing } from '@/components/FinancialCharts';
import { minorUnits } from '@/onboarding/model';
import { OnboardingStep } from '@/onboarding/OnboardingStep';
import { useOnboardingStore } from '@/store/onboardingStore';
import { formatCurrency } from '@/utils/currency';

export default function Goal() {
  const router = useRouter();
  const draft = useOnboardingStore((state) => state.draft);
  const update = useOnboardingStore((state) => state.update);
  const target = minorUnits(draft.goalTarget);
  const saved = minorUnits(draft.goalSaved);
  const remaining = Math.max(0, target - saved);
  const progress = target > 0 ? Math.min(1, saved / target) : 0;

  return (
    <OnboardingStep step="goal" title="Your first goal">
      {(errors) => (
        <>
          <AppInput
            label="Goal name"
            placeholder="Laptop"
            maxLength={100}
            value={draft.goalTitle}
            onChangeText={(goalTitle) => update({ goalTitle, skipGoal: false })}
            error={errors.goalTitle}
          />
          <AmountInput
            label="Target amount"
            currency={draft.currency}
            value={draft.goalTarget}
            onChangeText={(goalTarget) => update({ goalTarget, skipGoal: false })}
            error={errors.goalTarget}
          />
          <AmountInput
            label="Already saved"
            currency={draft.currency}
            value={draft.goalSaved}
            onChangeText={(goalSaved) => update({ goalSaved, skipGoal: false })}
            error={errors.goalSaved}
          />
          <TargetMonthPicker
            value={draft.targetDate}
            day={draft.targetDay}
            onDayChange={(targetDay) => update({ targetDay, skipGoal: false })}
            onChange={(targetDate) => update({ targetDate, skipGoal: false })}
            error={errors.targetDate}
          />
          {target > 0 && (
            <View style={{ alignItems: 'center', gap: 8, paddingTop: 6 }}>
              <GoalRing progress={progress} label="Goal progress preview" />
              <AppText variant="caption" tone="muted">
                Remaining · {formatCurrency(remaining / 100, draft.currency)}
              </AppText>
            </View>
          )}
          <View style={{ alignItems: 'center', paddingTop: 4 }}>
            <AppButton
              label="Skip for now — set later"
              variant="text"
              compact
              onPress={() => {
                update({ skipGoal: true });
                router.push('/onboarding/review');
              }}
            />
          </View>
        </>
      )}
    </OnboardingStep>
  );
}
