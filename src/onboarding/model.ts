import { z } from 'zod';

import { calculateMonthlyBalance } from '../finance/monthlyBalance';
import { validateTargetMonth } from './targetMonth';

export const currencies = ['INR', 'USD', 'EUR', 'GBP', 'AED'] as const;
export const frequencies = ['Monthly', 'Weekly', 'Yearly'] as const;
export const categories = ['Food', 'Transport', 'Bills', 'Shopping', 'Entertainment', 'Other'] as const;
export const steps = ['welcome', 'profile', 'income', 'expenses', 'savings', 'goal', 'review'] as const;
export const avatarChoices = ['hero', 'success', 'thinking'] as const;
export type NemoAvatar = (typeof avatarChoices)[number];

export type Currency = (typeof currencies)[number];
export type Category = (typeof categories)[number];
export type Step = (typeof steps)[number];

export const ageRanges = ['18–24', '25–34', '35–44', '45+'] as const;
export const employmentStatuses = ['Salaried', 'Self-employed', 'Student', 'Other'] as const;
export const financialChallenges = ['Saving more', 'Overspending', 'Paycheck plan', 'Reducing debt'] as const;

const draftSchema = z.object({
  name: z.string(), email: z.string(),
  currency: z.enum(currencies), theme: z.enum(['light', 'dark']),
  avatar: z.enum(avatarChoices).optional(),
  inputMode: z.enum(['manual', 'voice']).optional(),
  ageRange: z.string().optional(),
  employmentStatus: z.string().optional(),
  income: z.string(), incomeFrequency: z.enum(frequencies),
  fixedExpenses: z.string(), variableExpenses: z.string(),
  expenseCategories: z.array(z.object({ category: z.enum(categories), amount: z.string() }))
    .max(categories.length)
    .refine((items) => new Set(items.map(({ category }) => category)).size === items.length),
  currentSavings: z.string(), plannedMonthlySavings: z.string(),
  existingDebt: z.string().optional(),
  monthlyDebt: z.string().optional(),
  financialChallenge: z.string().optional(),
  goalTitle: z.string(), goalTarget: z.string(), goalSaved: z.string(), targetDate: z.string(),
  targetDay: z.number().int().min(1).max(31).optional(),
  skipGoal: z.boolean().optional(),
});

export type Draft = z.infer<typeof draftSchema>;
export const initialDraft: Draft = {
  name: '', email: '', currency: 'INR', theme: 'dark',
  income: '', incomeFrequency: 'Monthly', fixedExpenses: '', variableExpenses: '',
  expenseCategories: [], currentSavings: '', plannedMonthlySavings: '',
  goalTitle: '', goalTarget: '', goalSaved: '', targetDate: '',
};

export const savedOnboarding = z.object({
  version: z.literal(1),
  draft: draftSchema,
  currentStep: z.enum(steps),
  onboardingCompleted: z.boolean(),
});

export type Errors = Partial<Record<keyof Draft | Category, string>>;
export const formSteps = ['profile', 'income', 'expenses', 'savings', 'goal'] as const;

function toMinorUnits(value: string) {
  const match = /^(\d{1,12})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return undefined;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function amountError(value: string, positive = false) {
  if (!value.trim()) return 'Enter an amount.';
  const amount = toMinorUnits(value);
  if (amount === undefined) return 'Use a non-negative number with up to two decimal places.';
  if (positive && amount === 0) return 'Enter an amount greater than zero.';
}

export function validateStep(step: Step, draft: Draft, allowPast = false): Errors {
  const errors: Errors = {};
  switch (step) {
    case 'profile':
      if (!draft.name.trim()) errors.name = 'Enter your name.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
        errors.email = draft.email.trim() ? 'Enter a valid email address.' : 'Enter your email address.';
      }
      break;
    case 'income':
      errors.income = amountError(draft.income, true);
      if (!errors.income && monthlyIncome(draft) === 0) errors.income = 'Enter an amount worth at least 0.01 per month.';
      break;
    case 'expenses':
      errors.fixedExpenses = amountError(draft.fixedExpenses);
      errors.variableExpenses = amountError(draft.variableExpenses);
      for (const item of draft.expenseCategories) errors[item.category] = amountError(item.amount);
      break;
    case 'savings':
      errors.currentSavings = amountError(draft.currentSavings);
      errors.plannedMonthlySavings = amountError(draft.plannedMonthlySavings);
      break;
    case 'goal':
      if (draft.skipGoal) break;
      if (!draft.goalTitle.trim()) errors.goalTitle = 'Enter a goal name.';
      errors.goalTarget = amountError(draft.goalTarget, true);
      errors.goalSaved = amountError(draft.goalSaved);
      if (!errors.goalTarget && !errors.goalSaved &&
          minorUnits(draft.goalSaved) > minorUnits(draft.goalTarget)) {
        errors.goalSaved = 'Use an amount no greater than the goal target.';
      }
      errors.targetDate = validateTargetMonth(draft.targetDate, new Date(), allowPast);
      if (!allowPast && draft.targetDay !== undefined && !errors.targetDate) {
        const [y, m] = draft.targetDate.split('-').map(Number);
        const date = new Date(y, m - 1, draft.targetDay);
        const now = new Date(); now.setHours(0, 0, 0, 0);
        if (date.getMonth() !== m - 1 || date < now) errors.targetDate = 'Choose a valid date today or later.';
      }
      break;
  }
  return errors;
}

export function firstInvalidStep(draft: Draft, allowPast = false) {
  return formSteps.find((step) => Object.values(validateStep(step, draft, allowPast)).some(Boolean));
}

// Conversion and review arithmetic use minor units to avoid floating-point addition of amounts.
export function minorUnits(value: string) {
  return toMinorUnits(value) ?? 0;
}

export function monthlyIncome(draft: Draft) {
  const amount = minorUnits(draft.income);
  if (draft.incomeFrequency === 'Weekly') return Math.round(amount * 52 / 12);
  if (draft.incomeFrequency === 'Yearly') return Math.round(amount / 12);
  return amount;
}

export function createSnapshot(draft: Draft, allowPast = false) {
  if (firstInvalidStep(draft, allowPast)) return undefined;
  const income = monthlyIncome(draft);
  const fixed = minorUnits(draft.fixedExpenses);
  const variable = minorUnits(draft.variableExpenses);
  const { totalExpenses, remainingBalance } = calculateMonthlyBalance(income, fixed, variable);
  return {
    name: draft.name.trim(), email: draft.email.trim(), currency: draft.currency,
    theme: draft.theme, incomeFrequency: draft.incomeFrequency,
    ...(draft.avatar ? { avatar: draft.avatar } : {}),
    monthlyIncome: income / 100, fixedExpenses: fixed / 100, variableExpenses: variable / 100,
    totalExpenses: totalExpenses / 100, remainingBalance: remainingBalance / 100,
    expenseCategories: draft.expenseCategories.map((item) => ({
      category: item.category, amount: minorUnits(item.amount) / 100,
    })),
    currentSavings: minorUnits(draft.currentSavings) / 100,
    plannedMonthlySavings: minorUnits(draft.plannedMonthlySavings) / 100,
    ...(draft.ageRange ? { ageRange: draft.ageRange } : {}),
    ...(draft.employmentStatus ? { employmentStatus: draft.employmentStatus } : {}),
    ...(draft.existingDebt?.trim() ? { existingDebt: minorUnits(draft.existingDebt) / 100 } : {}),
    ...(draft.monthlyDebt?.trim() ? { monthlyDebt: minorUnits(draft.monthlyDebt) / 100 } : {}),
    ...(draft.financialChallenge ? { financialChallenge: draft.financialChallenge } : {}),
    ...(draft.skipGoal ? { skipGoal: true as const } : {}),
    goal: draft.skipGoal ? {
      title: '', targetAmount: 0, currentAmount: 0, targetDate: '',
    } : {
      title: draft.goalTitle.trim(), targetAmount: minorUnits(draft.goalTarget) / 100,
      currentAmount: minorUnits(draft.goalSaved) / 100, targetDate: draft.targetDate.trim(),
      ...(draft.targetDay ? { targetDay: draft.targetDay } : {}),
    },
  };
}

export type Snapshot = NonNullable<ReturnType<typeof createSnapshot>>;
