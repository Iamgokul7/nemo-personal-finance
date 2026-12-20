import { Feather } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AmountInput, AppButton, AppText, ChoiceField } from '@/components';
import { HoldConfirm } from '@/components/InteractionFeedback';
import { StatementReview } from '@/components/StatementReview';
import { MotionReveal, SwipeActions } from '@/motion';
import { categories, type Category } from '@/onboarding/model';
import { OnboardingStep } from '@/onboarding/OnboardingStep';
import { useLocalSession } from '@/store/localSessionStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';

export default function Expenses() {
  const { currency, email, fixedExpenses, variableExpenses, expenseCategories } = useOnboardingStore((state) => state.draft);
  const update = useOnboardingStore((state) => state.update);
  const sessionEmail = useLocalSession((state) => state.identity?.email);
  const { theme: { spacing, colors } } = useTheme();
  const [adding, setAdding] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [selected, setSelected] = useState<Category>();
  const [removing, setRemoving] = useState<Category>();

  const available = categories.filter((category) => !expenseCategories.some((item) => item.category === category));
  const category = selected && available.includes(selected) ? selected : undefined;

  return (
    <OnboardingStep step="expenses" title="Monthly expenses">
      {(errors) => (
        <>
          <AmountInput
            label="Fixed expenses"
            currency={currency}
            value={fixedExpenses}
            onChangeText={(fixedExpenses) => update({ fixedExpenses })}
            error={errors.fixedExpenses}
          />
          <AmountInput
            label="Variable expenses"
            currency={currency}
            value={variableExpenses}
            onChangeText={(variableExpenses) => update({ variableExpenses })}
            error={errors.variableExpenses}
          />

          <View style={styles.sectionCenter}>
            <AppText variant="label" tone="muted">Optional categories</AppText>
          </View>

          {expenseCategories.map((item, index) => (
            <MotionReveal key={item.category} delay={Math.min(index, 5) * 35}>
              <SwipeActions
                surfaceColor={colors.background}
                actions={[{ label: 'Remove', destructive: true, onPress: () => setRemoving(item.category) }]}
              >
                <View style={{ gap: spacing.xs }}>
                  <AmountInput
                    label={item.category}
                    currency={currency}
                    value={item.amount}
                    error={errors[item.category]}
                    onChangeText={(amount) =>
                      update({
                        expenseCategories: expenseCategories.map((entry) =>
                          entry.category === item.category ? { ...entry, amount } : entry),
                      })
                    }
                  />
                  {removing === item.category ? (
                    <View style={styles.centerRow}>
                      <HoldConfirm
                        label={`Remove ${item.category}`}
                        onConfirm={() => {
                          update({ expenseCategories: expenseCategories.filter((entry) => entry.category !== item.category) });
                          setRemoving(undefined);
                        }}
                      />
                      <AppButton label="Cancel" variant="text" compact onPress={() => setRemoving(undefined)} />
                    </View>
                  ) : (
                    <AppButton
                      label={`Remove ${item.category}`}
                      variant="text"
                      compact
                      onPress={() => setRemoving(item.category)}
                    />
                  )}
                </View>
              </SwipeActions>
            </MotionReveal>
          ))}

          {available.length > 0 && (adding ? (
            <MotionReveal origin style={{ gap: spacing.sm, alignItems: 'center' }}>
              <ChoiceField
                label="Choose a category"
                value={category}
                choices={available.map((value) => ({ value, label: value }))}
                onChange={setSelected}
              />
              <View style={styles.centerRow}>
                <AppButton
                  label="Add"
                  variant="primary"
                  compact
                  disabled={!category}
                  onPress={() => {
                    if (!category) return;
                    update({ expenseCategories: [...expenseCategories, { category, amount: '' }] });
                    setSelected(undefined);
                    setAdding(false);
                  }}
                />
                <AppButton label="Cancel" variant="text" compact onPress={() => setAdding(false)} />
              </View>
            </MotionReveal>
          ) : (
            <AppButton
              label="Add category"
              variant="secondary"
              compact
              leading={<Feather name="plus" size={16} color={colors.accent} />}
              onPress={() => setAdding(true)}
            />
          ))}

          {/* Clean two-line Optional statement upload trigger */}
          <View style={styles.importBlock}>
            <AppText variant="caption" tone="muted">Optional</AppText>
            <AppButton
              label={showImport ? 'Hide statement import' : 'Upload bank statement (CSV or PDF)'}
              variant="secondary"
              compact
              leading={<Feather name="upload" size={15} color={colors.accent} />}
              onPress={() => setShowImport(!showImport)}
            />
          </View>

          {showImport && (
            <MotionReveal origin>
              <StatementReview
                profile={email.trim() || sessionEmail?.trim() || 'onboarding-draft'}
                currency={currency}
                categories={[...categories]}
                onImported={(imported) => {
                  const expRows = imported.filter((t) => t.type === 'expense');
                  if (!expRows.length) return;
                  const fixedCents = expRows
                    .filter((t) => t.category.toLowerCase() === 'bills')
                    .reduce((sum, t) => sum + t.amountCents, 0);
                  const varCents = expRows
                    .filter((t) => t.category.toLowerCase() !== 'bills')
                    .reduce((sum, t) => sum + t.amountCents, 0);
                  const byCat = new Map<Category, number>();
                  for (const t of expRows) {
                    const matched = categories.find((c) => c.toLowerCase() === t.category.toLowerCase());
                    if (matched) byCat.set(matched, (byCat.get(matched) ?? 0) + t.amountCents);
                  }
                  const patch: Partial<ReturnType<typeof useOnboardingStore.getState>['draft']> = {};
                  if (!fixedExpenses.trim() && fixedCents > 0) patch.fixedExpenses = (fixedCents / 100).toFixed(2);
                  if (!variableExpenses.trim() && varCents > 0) patch.variableExpenses = (varCents / 100).toFixed(2);
                  if (byCat.size > 0) {
                    patch.expenseCategories = [...byCat.entries()].map(([cat, cents]) => ({
                      category: cat,
                      amount: (cents / 100).toFixed(2),
                    }));
                  }
                  if (Object.keys(patch).length > 0) update(patch);
                }}
              />
            </MotionReveal>
          )}
        </>
      )}
    </OnboardingStep>
  );
}

const styles = StyleSheet.create({
  sectionCenter: { alignItems: 'center', paddingTop: 4 },
  centerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  importBlock: { alignItems: 'center', gap: 6, paddingTop: 6 },
});
