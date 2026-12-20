import { useEffect } from 'react';

import { AppInput, ChoiceField } from '@/components';
import { ageRanges, currencies, employmentStatuses } from '@/onboarding/model';
import { OnboardingStep } from '@/onboarding/OnboardingStep';
import { useLocalSession } from '@/store/localSessionStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';

const currencyChoices = currencies.map((value) => ({ value, label: value }));
const ageChoices = ageRanges.map((value) => ({ value, label: value }));
const employmentChoices = employmentStatuses.map((value) => ({ value, label: value }));
const themeChoices = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

export default function Profile() {
  const { revealMode } = useTheme();
  const displayName = useLocalSession((state) => state.identity?.displayName);
  const draft = useOnboardingStore((state) => state.draft);
  const update = useOnboardingStore((state) => state.update);
  const email = useLocalSession((state) => state.identity?.email);

  useEffect(() => {
    if (email && draft.email !== email) update({ email });
    if (displayName && !draft.name.trim()) update({ name: displayName });
  }, [email, draft.email, displayName, draft.name, update]);

  return (
    <OnboardingStep step="profile" title="About you">
      {(errors) => (
        <>
          <AppInput
            label="Name"
            placeholder="Gokul"
            autoComplete="name"
            maxLength={100}
            value={draft.name}
            onChangeText={(name) => update({ name })}
            error={errors.name}
          />
          {!email && (
            <AppInput
              label="Email"
              placeholder="you@example.com"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={254}
              value={draft.email}
              onChangeText={(email) => update({ email })}
              error={errors.email}
            />
          )}
          <ChoiceField
            label="Currency"
            value={draft.currency}
            choices={currencyChoices}
            onChange={(currency) => update({ currency })}
          />
          <ChoiceField
            label="Theme"
            value={draft.theme}
            choices={themeChoices}
            onChange={(theme, origin) => {
              void revealMode(theme, origin).then(() => update({ theme }));
            }}
          />
          <ChoiceField
            label="Age range (optional)"
            value={draft.ageRange}
            choices={ageChoices}
            onChange={(ageRange) => update({ ageRange })}
          />
          <ChoiceField
            label="Work status (optional)"
            value={draft.employmentStatus}
            choices={employmentChoices}
            onChange={(employmentStatus) => update({ employmentStatus })}
          />
        </>
      )}
    </OnboardingStep>
  );
}
