import { z } from 'zod';

import { categories, currencies, type Snapshot } from '../onboarding/model';
import { calculateMonthlyBalance } from './monthlyBalance';

// The upper bound leaves room to add any two accepted amounts as safe integer cents.
const money = z.number().min(0).max(Math.floor(Number.MAX_SAFE_INTEGER / 200));
const overviewSchema = z.object({
  name: z.string().trim().min(1),
  currency: z.enum(currencies),
  monthlyIncome: money,
  fixedExpenses: money,
  variableExpenses: money,
  currentSavings: money,
  plannedMonthlySavings: money,
});
const goalSchema = z.object({
  title: z.string().trim().min(1),
  currentAmount: money,
  targetAmount: money.positive(),
  targetDate: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/),
});
const categorySchema = z.object({ category: z.enum(categories), amount: money });

type OverviewInput = Omit<Snapshot, 'goal' | 'expenseCategories'> &
  Partial<Pick<Snapshot, 'goal' | 'expenseCategories'>>;

function cents(amount: number) {
  return Math.round(amount * 100);
}

function percent(amount: number, total: number) {
  return total > 0 ? Math.round(Math.max(0, Math.min(1, amount / total)) * 100) : null;
}

export function getFinancialSnapshot(snapshot: OverviewInput | null | undefined) {
  const result = overviewSchema.safeParse(snapshot);
  if (!result.success) return undefined;

  const data = result.data;
  const income = cents(data.monthlyIncome);
  const savings = cents(data.plannedMonthlySavings);
  const { totalExpenses, remainingBalance } = calculateMonthlyBalance(
    income, cents(data.fixedExpenses), cents(data.variableExpenses),
  );
  const savedGoal = goalSchema.safeParse(snapshot?.goal);
  const goal = savedGoal.success && cents(savedGoal.data.targetAmount) > 0 ? {
    ...savedGoal.data,
    progress: percent(cents(savedGoal.data.currentAmount), cents(savedGoal.data.targetAmount)) ?? 0,
    remaining: Math.max(0, cents(savedGoal.data.targetAmount) - cents(savedGoal.data.currentAmount)) / 100,
  } : undefined;

  const breakdown = z.array(categorySchema).safeParse(snapshot?.expenseCategories);
  const expenseCategories = breakdown.success ? breakdown.data.map((item) => ({
    ...item,
    share: percent(cents(item.amount), totalExpenses),
  })) : [];

  let nextStep = 'Review your income and expenses when they change to keep this snapshot current.';
  if (remainingBalance < 0) {
    nextStep = 'Your expenses are higher than your monthly income.';
  } else if (income > 0 && remainingBalance > 0 && savings === 0) {
    nextStep = 'You have money left after expenses. Consider setting a monthly savings amount.';
  } else if (goal && goal.remaining > 0 && savings > 0) {
    nextStep = 'Keep your monthly savings consistent to stay on track with your goal.';
  } else if (remainingBalance > 0) {
    nextStep = 'You have money remaining after your current expenses.';
  }

  return {
    ...data,
    totalExpenses: totalExpenses / 100,
    remainingBalance: remainingBalance / 100,
    savingsRate: percent(savings, income),
    goal,
    expenseCategories,
    nextStep,
  };
}
