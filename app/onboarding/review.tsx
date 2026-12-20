import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppButton, AppCard, AppText, Divider } from '@/components';
import { Expandable, MotionReveal } from '@/motion';
import { createSnapshot, type Step } from '@/onboarding/model';
import { OnboardingStep, stepHref } from '@/onboarding/OnboardingStep';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';
import { formatCurrency, formatGoalMonth } from '@/utils/currency';

export default function Review() {
  const draft = useOnboardingStore((state) => state.draft);
  const complete = useOnboardingStore((state) => state.complete);
  const snapshot = createSnapshot(draft);

  return (
    <OnboardingStep step="review" title="Review snapshot" onComplete={complete}>
      {() => {
        if (!snapshot) return null;
        const amount = (value: number) => formatCurrency(value, snapshot.currency);
        const groups = [
          {
            title: 'Profile',
            summary: `${snapshot.name} · ${snapshot.currency} · ${snapshot.theme === 'dark' ? 'Dark' : 'Light'}`,
            step: 'profile' as const,
            rows: [
              ['Name', snapshot.name],
              ['Email', snapshot.email],
              ['Currency', snapshot.currency],
              ['Theme', snapshot.theme === 'dark' ? 'Dark' : 'Light'],
            ],
          },
          {
            title: 'Income & expenses',
            summary: `Income ${amount(snapshot.monthlyIncome)} · ${amount(snapshot.remainingBalance)} left / mo`,
            step: 'income' as const,
            rows: [
              [snapshot.incomeFrequency === 'Monthly' ? 'Monthly income' : `Monthly income (${snapshot.incomeFrequency})`, amount(snapshot.monthlyIncome)],
              ['Fixed expenses', amount(snapshot.fixedExpenses)],
              ['Variable expenses', amount(snapshot.variableExpenses)],
              ['Remaining balance', amount(snapshot.remainingBalance)],
            ],
          },
          ...(snapshot.expenseCategories.length > 0 ? [{
            title: 'Categories',
            summary: `${snapshot.expenseCategories.length} set`,
            step: 'expenses' as const,
            rows: snapshot.expenseCategories.map(({ category, amount: value }) => [category, amount(value)]),
          }] : []),
          {
            title: 'Savings',
            summary: `${amount(snapshot.plannedMonthlySavings)} / mo`,
            step: 'savings' as const,
            rows: [
              ['Current savings', amount(snapshot.currentSavings)],
              ['Monthly plan', amount(snapshot.plannedMonthlySavings)],
            ],
          },
          {
            title: 'Goal',
            summary: snapshot.skipGoal || !snapshot.goal.title
              ? 'Skipped — add anytime in Goals'
              : `${snapshot.goal.title} · ${amount(snapshot.goal.targetAmount)}`,
            step: 'goal' as const,
            rows: snapshot.skipGoal || !snapshot.goal.title
              ? [['Status', 'Skipped for now']]
              : [
                ['Name', snapshot.goal.title],
                ['Target', amount(snapshot.goal.targetAmount)],
                ['Already saved', amount(snapshot.goal.currentAmount)],
                ['Target date', formatGoalMonth(snapshot.goal.targetDate)],
              ],
          },
        ];

        return groups.map(({ title, summary, rows, step }, groupIndex) => (
          <MotionReveal key={title} delay={Math.min(groupIndex, 5) * 35}>
            <ReviewGroup title={title} summary={summary} rows={rows} step={step} defaultExpanded={groupIndex === 0} />
          </MotionReveal>
        ));
      }}
    </OnboardingStep>
  );
}

function ReviewGroup({ title, summary, rows, step, defaultExpanded }: {
  title: string; summary: string; rows: string[][]; step: Step; defaultExpanded: boolean;
}) {
  const { theme: { colors, spacing } } = useTheme();
  const router = useRouter();
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <AppCard>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={styles.header}
      >
        <View style={{ flex: 1, gap: 2, alignItems: 'center', paddingLeft: 20 }}>
          <AppText variant="label">{title}</AppText>
          <AppText variant="caption" tone="muted">{summary}</AppText>
        </View>
        <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={19} color={colors.textMuted} />
      </Pressable>
      <Expandable expanded={expanded}>
        <View style={{ gap: spacing.sm, paddingTop: spacing.sm }}>
          {rows.map(([label, value], index) => (
            <View key={label} style={{ gap: 2 }}>
              {index > 0 && <Divider />}
              <View style={styles.row}>
                <AppText variant="caption" tone="muted">{label}</AppText>
                <AppText variant="label">{value}</AppText>
              </View>
            </View>
          ))}
          <View style={styles.editWrap}>
            <AppButton
              label="Edit"
              variant="secondary"
              compact
              onPress={() => router.push({ pathname: stepHref(step), params: { fromReview: '1' } })}
            />
          </View>
        </View>
      </Expandable>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  editWrap: { alignItems: 'center', paddingTop: 4 },
});
