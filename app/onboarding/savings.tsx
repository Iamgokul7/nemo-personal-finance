import { AmountInput, ChoiceField } from '@/components';
import { financialChallenges } from '@/onboarding/model';
import { OnboardingStep } from '@/onboarding/OnboardingStep';
import { useOnboardingStore } from '@/store/onboardingStore';

const challengeChoices = financialChallenges.map((value) => ({ value, label: value }));

export default function Savings() {
  const { currency, currentSavings, plannedMonthlySavings, existingDebt, monthlyDebt, financialChallenge } = useOnboardingStore((state) => state.draft);
  const update = useOnboardingStore((state) => state.update);

  return (
    <OnboardingStep step="savings" title="Savings & commitments">
      {(errors) => (
        <>
          <AmountInput
            label="Current savings"
            currency={currency}
            value={currentSavings}
            onChangeText={(currentSavings) => update({ currentSavings })}
            error={errors.currentSavings}
          />
          <AmountInput
            label="Planned monthly savings"
            currency={currency}
            value={plannedMonthlySavings}
            onChangeText={(plannedMonthlySavings) => update({ plannedMonthlySavings })}
            error={errors.plannedMonthlySavings}
          />
          <AmountInput
            label="Existing total debt (optional)"
            currency={currency}
            value={existingDebt ?? ''}
            onChangeText={(existingDebt) => update({ existingDebt })}
          />
          <AmountInput
            label="Monthly debt / EMI (optional)"
            currency={currency}
            value={monthlyDebt ?? ''}
            onChangeText={(monthlyDebt) => update({ monthlyDebt })}
          />
          <ChoiceField
            label="Main focus (optional)"
            value={financialChallenge}
            choices={challengeChoices}
            onChange={(financialChallenge) => update({ financialChallenge })}
          />
        </>
      )}
    </OnboardingStep>
  );
}
