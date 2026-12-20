import { mergeBudgetCategories, summarizeBudget } from '@/finance/budgetModel';
import { currentMonth, importOnboardingGoal, withPrimary } from '@/finance/goalModel';
import { calculateGoalProgress } from '@/finance/goals';
import { localDateKey } from '@/finance/localDate';
import { getFinancialSnapshot } from '@/finance/snapshot';
import type { Snapshot } from '@/onboarding/model';
import { readStoredBudget, useBudgetStore } from '@/store/budgetStore';
import { readStoredGoals, useGoalStore } from '@/store/goalStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { readStoredIncomeSources, totalAdditionalMonthlyIncomeCents, normalizeIncomeToMonthlyCents } from '@/store/incomeStore';
import { currentProfileScope } from '@/store/profileScope';
import { readStoredTransactions } from '@/store/transactionStore';
import type { FinancialContext } from './types';

async function budgetContext(snapshot: Snapshot, timestamp: string, transactions: Awaited<ReturnType<typeof readStoredTransactions>>): Promise<FinancialContext['budget']> {
  const current = useBudgetStore.getState();
  const inMemory = current.hydrated && current.source?.email === snapshot.email && current.source?.currency === snapshot.currency;
  const record = inMemory ? undefined : await readStoredBudget(snapshot.currency, snapshot.email);
  if ((inMemory && current.storageError) || (record?.exists && !record.saved)) return null;
  const base = inMemory ? current.categories : mergeBudgetCategories(snapshot, record?.saved?.allocations ?? [], timestamp);
  const categories = base.map(({ name, actualSpentCents, budgetLimitCents }) => ({
    name, budgetLimitCents, actualSpentCents: actualSpentCents + transactions
      .filter(row => row.type === 'expense' && row.category.toLowerCase() === name.toLowerCase())
      .reduce((sum, row) => sum + row.amountCents, 0),
  }));
  for (const row of transactions.filter(item => item.type === 'expense')) {
    if (!categories.some(c => c.name.toLowerCase() === row.category.toLowerCase())) {
      categories.push({ name: row.category, budgetLimitCents: 0, actualSpentCents: transactions
        .filter(item => item.type === 'expense' && item.category.toLowerCase() === row.category.toLowerCase())
        .reduce((sum, item) => sum + item.amountCents, 0) });
    }
  }
  const summary = summarizeBudget(categories);
  return {
    categories, overBudgetCategories: categories.filter(row => row.actualSpentCents > row.budgetLimitCents),
    totalBudgetCents: summary.totalBudgetCents, totalActualCents: summary.totalActualCents,
    remainingCents: summary.remainingCents, isStartingBudget: !inMemory && record?.exists === false,
  };
}

async function goalContext(snapshot: Snapshot, now: Date, scope: string): Promise<FinancialContext['goals']> {
  const current = useGoalStore.getState();
  const inMemory = current.hydrated && current.scope === scope;
  const record = inMemory ? undefined : await readStoredGoals(snapshot);
  if ((inMemory && current.storageError) || (record?.exists && !record.goals)) return null;
  const preview = record?.exists === false ? importOnboardingGoal(snapshot, now.toISOString()) : undefined;
  const goals = inMemory ? current.goals : withPrimary(record?.goals ?? (preview ? [preview] : []));
  return goals.filter(goal => goal.currency === snapshot.currency).map(goal => ({
    title: goal.title, currency: goal.currency, isPrimary: goal.isPrimary,
    targetMonth: goal.targetMonth, targetYear: goal.targetYear,
    targetAmountCents: goal.targetAmountCents, currentAmountCents: goal.currentAmountCents,
    ...calculateGoalProgress(goal, currentMonth(now)),
  }));
}

export async function readFinancialContext(): Promise<FinancialContext | null> {
  const { onboardingCompleted, snapshot } = useOnboardingStore.getState();
  const overview = getFinancialSnapshot(snapshot);
  const scope = currentProfileScope();
  if (!onboardingCompleted || !snapshot || !overview || !scope) return null;
  const now = new Date();
  const owner = useOnboardingStore.getState().activeUid ?? snapshot.email;
  const [all, extraSources] = await Promise.all([
    readStoredTransactions(snapshot.email, snapshot.currency).catch(() => null),
    readStoredIncomeSources(owner).catch(() => []),
  ]);
  const month = localDateKey(now).slice(0, 7);
  const transactions = (all ?? []).filter(row => row.date.startsWith(month));
  const [budget, goals] = await Promise.all([
    all ? budgetContext(snapshot, now.toISOString(), transactions).catch(() => null) : Promise.resolve(null),
    goalContext(snapshot, now, scope).catch(() => null),
  ]);
  if (scope !== currentProfileScope()) return null;
  const cents = (value: number) => Math.round(value * 100);
  const extraIncomeCents = totalAdditionalMonthlyIncomeCents(extraSources);
  const income = cents(overview.monthlyIncome) + extraIncomeCents + transactions.filter(r => r.type === 'income').reduce((n, r) => n + r.amountCents, 0);
  const expenses = cents(overview.totalExpenses) + transactions.filter(r => r.type === 'expense').reduce((n, r) => n + r.amountCents, 0);
  const distribution = new Map(overview.expenseCategories.map(row => [row.category as string, cents(row.amount)]));
  const categorized = [...distribution.values()].reduce((sum, value) => sum + value, 0);
  if (categorized < cents(overview.totalExpenses)) distribution.set('Uncategorized', cents(overview.totalExpenses) - categorized);
  for (const row of transactions.filter(r => r.type === 'expense')) {
    const name = [...distribution.keys()].find(key => key.toLowerCase() === row.category.toLowerCase()) ?? row.category;
    distribution.set(name, (distribution.get(name) ?? 0) + row.amountCents);
  }
  return {
    displayName: overview.name, currency: overview.currency, monthlyIncomeCents: income,
    fixedExpensesCents: cents(overview.fixedExpenses), variableExpensesCents: cents(overview.variableExpenses),
    totalExpensesCents: expenses, remainingBalanceCents: income - expenses,
    plannedSavingsCents: cents(overview.plannedMonthlySavings), currentSavingsCents: cents(overview.currentSavings),
    ...(snapshot.existingDebt ? { existingDebtCents: cents(snapshot.existingDebt) } : {}),
    ...(snapshot.monthlyDebt ? { monthlyDebtCents: cents(snapshot.monthlyDebt) } : {}),
    ...(snapshot.financialChallenge ? { financialChallenge: snapshot.financialChallenge } : {}),
    ...(extraSources.length ? {
      incomeSources: extraSources.map(s => ({
        name: s.name,
        monthlyAmountCents: normalizeIncomeToMonthlyCents(s.amountCents, s.frequency),
        frequency: s.frequency,
      })),
    } : {}),
    savingsRate: income ? Math.round(Math.min(1, cents(overview.plannedMonthlySavings) / income) * 100) : null,
    budget, goals, expenseCategories: [...distribution].map(([name, amountCents]) => ({ name, amountCents })),
    transactions: all ? [...all].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
      .map(({ date, description, category, amountCents, type }) => ({ date, description, category, amountCents, type })) : null,
  };
}

