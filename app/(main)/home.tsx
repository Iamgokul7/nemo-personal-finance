import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppButton, AppCard, AppText, Divider, EmptyState, ProgressBar, Screen, SectionHeader } from '@/components';
import { AnimatedAmount } from '@/components/AnimatedAmount';
import { AllocationChart, ComparisonBars, ConcentricGoalRingsCard, type GoalRingEntry } from '@/components/FinancialCharts';
import { MascotArrival, NemoMascot } from '@/components/NemoMascot';
import { calculateGoalProgress } from '@/finance/goals';
import { currentMonth } from '@/finance/goalModel';
import { generateFinancialInsights } from '@/finance/insights';
import { localDateKey } from '@/finance/localDate';
import { getFinancialSnapshot } from '@/finance/snapshot';
import { MotionPressable, MotionReveal } from '@/motion';
import { useBudgetStore } from '@/store/budgetStore';
import { useGoalStore } from '@/store/goalStore';
import { totalAdditionalMonthlyIncomeCents, useIncomeStore } from '@/store/incomeStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { profileScope } from '@/store/profileScope';
import { useTransactionStore } from '@/store/transactionStore';
import { useTheme } from '@/theme';
import { formatCurrency, formatGoalMonth } from '@/utils/currency';

function greeting(hour: number) {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const router = useRouter();
  const arrival = useContext(MascotArrival);
  const { theme: { colors, radius, spacing } } = useTheme();
  const completed = useOnboardingStore((state) => state.onboardingCompleted);
  const snapshot = useOnboardingStore((state) => state.snapshot);
  const ready = useOnboardingStore((state) => state.ready);
  const storageError = useOnboardingStore((state) => state.storageError);
  const hydrate = useOnboardingStore((state) => state.hydrate);
  const transactions = useTransactionStore((state) => state.rows);
  const budgetSource = useBudgetStore((state) => state.source);
  const budgetCategories = useBudgetStore((state) => state.categories);
  const budgetReady = useBudgetStore((state) => state.hydrated);
  const initializeBudget = useBudgetStore((state) => state.initializeFromOnboarding);
  const goals = useGoalStore((state) => state.goals);
  const goalScope = useGoalStore((state) => state.scope);
  const goalsReady = useGoalStore((state) => state.hydrated);
  const goalError = useGoalStore((state) => state.storageError);
  const initializeGoals = useGoalStore((state) => state.initializeFromOnboarding);
  const loadTransactions = useTransactionStore((state) => state.load);
  const incomeSources = useIncomeStore((state) => state.sources);
  const loadIncomeSources = useIncomeStore((state) => state.load);
  const activeUid = useOnboardingStore((state) => state.activeUid);
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    if (refreshing || !snapshot) return;
    setRefreshing(true);
    try {
      await Promise.all([
        hydrate(),
        initializeGoals(snapshot),
        initializeBudget(snapshot),
        loadTransactions(snapshot.email, snapshot.currency),
        loadIncomeSources(activeUid ?? snapshot.email),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (completed && snapshot) {
      void initializeGoals(snapshot);
      void initializeBudget(snapshot);
      void loadTransactions(snapshot.email, snapshot.currency);
      void loadIncomeSources(activeUid ?? snapshot.email);
    }
  }, [completed, snapshot, activeUid, initializeGoals, initializeBudget, loadTransactions, loadIncomeSources]);

  const overview = getFinancialSnapshot(completed ? snapshot : undefined);

  const insights = useMemo(() => {
    if (!overview || !snapshot) return [];
    const month = localDateKey().slice(0, 7);
    const currentRows = transactions.filter(
      (row) => row.profileId === snapshot.email && row.currency === overview.currency && row.date.startsWith(month),
    );
    const extraIncomeCents = totalAdditionalMonthlyIncomeCents(incomeSources);
    const monthlyIncomeCents = Math.round(overview.monthlyIncome * 100) + extraIncomeCents +
      currentRows.filter((x) => x.type === 'income').reduce((a, b) => a + b.amountCents, 0);
    const totalExpensesCents = Math.round(overview.totalExpenses * 100) +
      currentRows.filter((x) => x.type === 'expense').reduce((a, b) => a + b.amountCents, 0);
    const remainingBalanceCents = monthlyIncomeCents - totalExpensesCents;
    const catMap = new Map(overview.expenseCategories.map((x) => [x.category as string, Math.round(x.amount * 100)]));
    for (const row of currentRows.filter((x) => x.type === 'expense')) {
      const key = [...catMap.keys()].find((k) => k.toLowerCase() === row.category.toLowerCase()) ?? row.category;
      catMap.set(key, (catMap.get(key) ?? 0) + row.amountCents);
    }
    const mergedBudget = budgetReady && budgetSource === snapshot
      ? budgetCategories.map((category) => ({
        name: category.name,
        budgetLimitCents: category.budgetLimitCents,
        actualSpentCents: category.actualSpentCents + currentRows
          .filter((row) => row.type === 'expense' && row.category.toLowerCase() === category.name.toLowerCase())
          .reduce((sum, row) => sum + row.amountCents, 0),
      }))
      : [];
    const overBudget = mergedBudget.filter((c) => c.actualSpentCents > c.budgetLimitCents);
    const scopedGoals = goalsReady && goalScope === profileScope(snapshot) && !goalError
      ? goals.filter((g) => g.currency === overview.currency).map((g) => ({
        ...g,
        ...calculateGoalProgress(g, currentMonth(new Date())),
      }))
      : [];

    return generateFinancialInsights({
      displayName: overview.name,
      currency: overview.currency,
      monthlyIncomeCents,
      fixedExpensesCents: Math.round(snapshot.fixedExpenses * 100),
      variableExpensesCents: Math.round(snapshot.variableExpenses * 100),
      totalExpensesCents,
      remainingBalanceCents,
      plannedSavingsCents: Math.round(overview.plannedMonthlySavings * 100),
      currentSavingsCents: Math.round(overview.currentSavings * 100),
      savingsRate: overview.savingsRate,
      expenseCategories: [...catMap].map(([name, amountCents]) => ({ name, amountCents })),
      budget: mergedBudget.length
        ? {
          categories: mergedBudget,
          overBudgetCategories: overBudget,
          totalBudgetCents: mergedBudget.reduce((s, c) => s + c.budgetLimitCents, 0),
          totalActualCents: mergedBudget.reduce((s, c) => s + c.actualSpentCents, 0),
          remainingCents: mergedBudget.reduce((s, c) => s + (c.budgetLimitCents - c.actualSpentCents), 0),
          isStartingBudget: false,
        }
        : null,
      goals: scopedGoals,
      transactions: currentRows,
    });
  }, [overview, snapshot, transactions, incomeSources, budgetReady, budgetSource, budgetCategories, goalsReady, goalScope, goalError, goals]);

  if (!ready) {
    return (
      <Screen scroll>
        <EmptyState
          title={storageError ? 'Your financial picture could not be loaded' : 'Opening your financial picture'}
          description={storageError ?? 'Nemo is loading the information saved on this device.'}
          action={storageError ? { label: 'Try again', onPress: () => { void hydrate(); } } : undefined}
        />
      </Screen>
    );
  }

  if (!overview) {
    return (
      <Screen scroll>
        <EmptyState
          title="Your financial snapshot is incomplete"
          description="Finish onboarding to see your income, expenses, and savings here."
          action={{ label: 'Return to onboarding', onPress: () => router.replace('/onboarding/welcome') }}
        />
      </Screen>
    );
  }

  const { savingsRate, expenseCategories } = overview;
  const month = localDateKey().slice(0, 7);
  const currentRows = transactions.filter(
    (row) => row.profileId === snapshot?.email && row.currency === overview.currency && row.date.startsWith(month),
  );
  const distribution = new Map(expenseCategories.map((x) => [x.category as string, Math.round(x.amount * 100)]));
  const expenseRows = currentRows.filter((x) => x.type === 'expense');
  for (const row of expenseRows) {
    const key = [...distribution.keys()].find((k) => k.toLowerCase() === row.category.toLowerCase()) ?? row.category;
    distribution.set(key, (distribution.get(key) ?? 0) + row.amountCents);
  }
  const recordedIncome = currentRows.filter((x) => x.type === 'income').reduce((a, b) => a + b.amountCents, 0);
  const extraMonthlyIncome = totalAdditionalMonthlyIncomeCents(incomeSources);
  const recordedExpenses = expenseRows.reduce((a, b) => a + b.amountCents, 0);
  const chartIncome = Math.round(overview.monthlyIncome * 100) + extraMonthlyIncome + recordedIncome;
  const chartExpenses = Math.round(overview.totalExpenses * 100) + recordedExpenses;
  const baselineCategories = expenseCategories.reduce((sum, x) => sum + Math.round(x.amount * 100), 0);
  const baselineExpenses = Math.round(overview.totalExpenses * 100);
  if (distribution.size === 0 && snapshot && (snapshot.fixedExpenses > 0 || snapshot.variableExpenses > 0)) {
    if (snapshot.fixedExpenses > 0) distribution.set('Fixed expenses', Math.round(snapshot.fixedExpenses * 100));
    if (snapshot.variableExpenses > 0) distribution.set('Variable expenses', Math.round(snapshot.variableExpenses * 100));
  } else if (baselineCategories < baselineExpenses) {
    distribution.set('Other', (distribution.get('Other') ?? 0) + (baselineExpenses - baselineCategories));
  }
  const balance = (chartIncome - chartExpenses) / 100;
  const activeGoalsList = goalsReady && goalScope === profileScope(snapshot) && !goalError
    ? [...goals]
      .filter((g) => g.currency === overview.currency)
      .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
    : [];
  const amount = (value: number) => formatCurrency(value, overview.currency);
  const goalRingEntries: GoalRingEntry[] = activeGoalsList.map((g) => {
    const p = calculateGoalProgress(g, currentMonth(new Date()));
    return {
      id: g.id,
      title: g.title,
      progress: p.progress,
      savedText: amount(g.currentAmountCents / 100),
      targetText: amount(g.targetAmountCents / 100),
      subtitle: formatGoalMonth(`${g.targetYear}-${String(g.targetMonth).padStart(2, '0')}`),
      status: p.status,
      paused: g.paused,
    };
  });
  const balanceTone = balance < 0 ? 'warning' : balance > 0 ? 'success' : 'default';
  const recentRows = [...currentRows].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const topInsight = insights[0];

  return (
    <Screen
      scroll
      navigationTab="home"
      refreshing={refreshing}
      onRefresh={() => { void refresh(); }}
      contentStyle={{ gap: spacing.lg }}
    >
      {/* Greeting Header */}
      <MotionReveal style={styles.greetingRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="caption" tone="muted">{greeting(new Date().getHours())}</AppText>
          <AppText variant="title" accessibilityRole="header">{overview.name}</AppText>
        </View>
        <NemoMascot
          from={arrival === 'completed' ? 'happy' : undefined}
          state={arrival === 'completed' ? 'success' : snapshot?.avatar ?? 'idle'}
          size={92}
        />
      </MotionReveal>

      {/* Hero Balance Card */}
      <AppCard>
        <View style={{ gap: spacing.xs }}>
          <View style={styles.badgeRow}>
            <AppText variant="label" tone="muted">Available this month</AppText>
            <View style={[styles.badge, { borderRadius: radius.full, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
              <AppText variant="caption" tone="muted" style={{ fontSize: 10 }}>
                {currentRows.length > 0 ? 'Est. + Actual' : 'Estimated'}
              </AppText>
            </View>
          </View>
          <AnimatedAmount value={balance} format={amount} variant="title" tone={balanceTone} style={styles.heroAmount} />
          {balance < 0 && <AppText tone="warning" variant="caption">Expenses exceed monthly income</AppText>}
        </View>
        <Divider />
        <ComparisonBars rows={[
          { label: `Income · ${amount(chartIncome / 100)}`, cents: chartIncome },
          { label: `Expenses · ${amount(chartExpenses / 100)}`, cents: chartExpenses },
        ]} />
        <View style={styles.setupNoteRow}>
          <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>
            Setup estimate: {amount(overview.monthlyIncome)} in · {amount(overview.totalExpenses)} out
          </AppText>
        </View>
      </AppCard>

      {/* Personalized AI Insight Pill */}
      {topInsight && (
        <MotionReveal delay={40}>
          <MotionPressable
            accessibilityRole="button"
            onPress={() => router.navigate('/assistant')}
            style={[styles.insightCard, {
              borderRadius: radius.card,
              backgroundColor: colors.surface,
              borderColor: topInsight.tone === 'warning' ? colors.warning : colors.accent,
              padding: spacing.md,
              gap: spacing.sm,
            }]}
          >
            <View style={[styles.insightIcon, { backgroundColor: colors.surfaceMuted, borderRadius: radius.full }]}>
              <Feather
                name={topInsight.icon}
                size={16}
                color={topInsight.tone === 'warning' ? colors.warning : colors.accent}
              />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="label" tone={topInsight.tone === 'warning' ? 'warning' : 'accent'}>
                {topInsight.title}
              </AppText>
              <AppText variant="caption" tone="muted">{topInsight.summary}</AppText>
            </View>
            <Feather name="chevron-right" size={18} color={colors.textMuted} />
          </MotionPressable>
        </MotionReveal>
      )}

      {/* Savings & Primary Goal */}
      <AppCard revealDelay={65}>
        <SectionHeader title="Savings" />
        <View style={styles.metricsRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="caption" tone="muted">Current</AppText>
            <AnimatedAmount value={overview.currentSavings} format={amount} variant="heading" style={styles.numerals} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="caption" tone="muted">Monthly plan</AppText>
            <AnimatedAmount value={overview.plannedMonthlySavings} format={amount} variant="heading" style={styles.numerals} />
          </View>
        </View>
        {savingsRate !== null && (
          <View style={{ gap: spacing.xs }}>
            <View style={styles.splitRow}>
              <AppText variant="caption" tone="muted">Savings rate</AppText>
              <AppText variant="label" tone="accent">{savingsRate}%</AppText>
            </View>
            <ProgressBar progress={savingsRate / 100} accessibilityLabel="Savings rate" />
          </View>
        )}
      </AppCard>

      {goalRingEntries.length > 0 ? (
        <ConcentricGoalRingsCard
          goals={goalRingEntries}
          title={goalRingEntries.length === 1 ? 'Your goal' : 'Your goals'}
          onPressHeader={() => router.navigate('/goals')}
        />
      ) : (
        <AppCard revealDelay={90}>
          <EmptyState
            title="Set a savings goal"
            description={goalError ?? 'Track something meaningful right on your dashboard.'}
            action={{ label: 'Open Goals', onPress: () => router.navigate('/goals') }}
          />
        </AppCard>
      )}

      {/* Expense Breakdown Donut */}
      <AllocationChart
        title="Spending breakdown"
        items={[...distribution].map(([label, cents]) => ({ label, cents }))}
        format={(c) => amount(c / 100)}
      />

      {/* Compact Recent Activity */}
      <AppCard>
        <View style={styles.splitRow}>
          <AppText variant="heading">Recent activity</AppText>
          <AppButton label="Manage" variant="text" onPress={() => router.navigate('/budget')} />
        </View>
        {recentRows.length === 0 ? (
          <AppText variant="caption" tone="muted">
            Import a bank statement or log a transaction in Budget.
          </AppText>
        ) : (
          recentRows.map((row, idx) => (
            <View key={row.id} style={{ gap: 6 }}>
              {idx > 0 && <Divider />}
              <View style={styles.splitRow}>
                <View style={{ flex: 1, gap: 1 }}>
                  <AppText variant="label" numberOfLines={1}>{row.description}</AppText>
                  <AppText variant="caption" tone="muted">{row.date} · {row.category}</AppText>
                </View>
                <AppText variant="label" tone={row.type === 'income' ? 'accent' : 'default'} style={styles.numerals}>
                  {row.type === 'income' ? '+' : '−'}{amount(row.amountCents / 100)}
                </AppText>
              </View>
            </View>
          ))
        )}
      </AppCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 3 },
  heroAmount: { fontSize: 34, lineHeight: 40, fontVariant: ['tabular-nums'] },
  numerals: { fontVariant: ['tabular-nums'] },
  splitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  setupNoteRow: { alignItems: 'center', paddingTop: 2 },
  metricsRow: { flexDirection: 'row', gap: 16 },
  insightCard: { flexDirection: 'row', alignItems: 'center', borderWidth: 1 },
  insightIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  goalCardRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});
