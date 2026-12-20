import { AmountInput, AppText, ChoiceField } from '@/components';
import { frequencies, monthlyIncome } from '@/onboarding/model';
import { OnboardingStep } from '@/onboarding/OnboardingStep';
import { useOnboardingStore } from '@/store/onboardingStore';
import { formatCurrency } from '@/utils/currency';

const frequencyChoices = frequencies.map((value) => ({ value, label: value }));

export default function Income() {
  const draft = useOnboardingStore((state) => state.draft);
  const update = useOnboardingStore((state) => state.update);
  const normalized = monthlyIncome(draft);

  return (
    <OnboardingStep step="income" title="Your income">
      {(errors) => (
        <>
          <ChoiceField
            label="Frequency"
            value={draft.incomeFrequency}
            choices={frequencyChoices}
            onChange={(incomeFrequency) => update({ incomeFrequency })}
          />
          <AmountInput
            label={`${draft.incomeFrequency} take-home`}
            currency={draft.currency}
            value={draft.income}
            onChangeText={(income) => update({ income })}
            error={errors.income}
          />
          {normalized > 0 && draft.incomeFrequency !== 'Monthly' && (
            <AppText variant="caption" tone="accent" style={{ textAlign: 'center' }}>
              ≈ {formatCurrency(normalized / 100, draft.currency)} / month
            </AppText>
          )}
        </>
      )}
    </OnboardingStep>
  );
}
