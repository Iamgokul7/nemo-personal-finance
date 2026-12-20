import { z } from 'zod';

import { currencies, type Snapshot } from '../onboarding/model';
import { maxEditableAmountCents } from './money';

export const maxGoalTitleLength = 100;
// This count keeps sums of the largest accepted amounts within safe integer cents.
export const maxGoals = 50;

const goalFields = z.object({
  title: z.string().trim().min(1, 'Enter a goal title.').max(maxGoalTitleLength, 'Use 100 characters or fewer.'),
  targetAmountCents: z.number({ error: 'Enter a valid target amount.' })
    .int().positive('Enter a target amount greater than zero.').max(maxEditableAmountCents, 'Enter a smaller target amount.'),
  currentAmountCents: z.number({ error: 'Enter a valid amount saved.' })
    .int().nonnegative('Amount saved cannot be negative.').max(maxEditableAmountCents, 'Enter a smaller amount saved.'),
  targetMonth: z.number({ error: 'Enter a month from 1 to 12.' })
    .int().min(1, 'Enter a month from 1 to 12.').max(12, 'Enter a month from 1 to 12.'),
  targetYear: z.number({ error: 'Enter a four-digit year.' })
    .int().min(1000, 'Enter a four-digit year.').max(9999, 'Enter a four-digit year.'),
  currency: z.enum(currencies),
});

function savedWithinTarget(values: Pick<GoalInput, 'targetAmountCents' | 'currentAmountCents'>) {
  return values.currentAmountCents <= values.targetAmountCents;
}

const savingCheck = { path: ['currentAmountCents'], message: 'Amount saved cannot exceed your target.' };
const goalSchema = goalFields.extend({
  id: z.string().min(1),
  isPrimary: z.boolean(),
  paused: z.boolean().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).refine(savedWithinTarget, savingCheck);
const goalInputSchema = goalFields.refine(savedWithinTarget, savingCheck);

export type Goal = z.infer<typeof goalSchema>;
export type GoalInput = z.infer<typeof goalFields>;
export type GoalErrors = Partial<Record<keyof GoalInput, string>>;
export type GoalSource = Pick<Snapshot, 'currency' | 'email'> & Partial<Pick<Snapshot, 'goal'>>;
export type Month = { year: number; month: number };

function titleKey(title: string) {
  return title.trim().normalize('NFKC').toLowerCase();
}

export const savedGoalsSchema = z.object({
  version: z.literal(1),
  goals: z.array(goalSchema).max(maxGoals).refine((goals) => (
    new Set(goals.map((goal) => goal.id)).size === goals.length &&
    new Set(goals.map((goal) => `${goal.currency}:${titleKey(goal.title)}`)).size === goals.length
  )),
});

export function currentMonth(date: Date): Month {
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function monthsUntil(target: Pick<GoalInput, 'targetMonth' | 'targetYear'>, now: Month) {
  return (target.targetYear - now.year) * 12 + target.targetMonth - now.month;
}

export function validateGoal(input: GoalInput, goals: readonly Goal[], now: Month, existing?: Goal) {
  const parsed = goalInputSchema.safeParse(input);
  if (!parsed.success) {
    const errors: GoalErrors = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof GoalInput;
      errors[field] ??= issue.message;
    }
    return { errors } as const;
  }

  const values = parsed.data;
  const errors: GoalErrors = {};
  if (goals.some((goal) => goal.id !== existing?.id && goal.currency === values.currency &&
    titleKey(goal.title) === titleKey(values.title))) {
    errors.title = 'A goal with this title already exists in this currency.';
  }
  const sameDate = existing?.targetMonth === values.targetMonth && existing.targetYear === values.targetYear;
  if (!sameDate && monthsUntil(values, now) < 0) {
    errors.targetMonth = 'Choose this month or a future month.';
  }
  return Object.keys(errors).length ? { errors } as const : { values } as const;
}

export function importOnboardingGoal(source: GoalSource, timestamp: string): Goal | undefined {
  const initial = source.goal;
  if (!initial || typeof initial.targetDate !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(initial.targetDate)) {
    return undefined;
  }
  const [year, month] = initial.targetDate.split('-').map(Number);
  return goalSchema.safeParse({
    id: 'onboarding-goal', title: initial.title,
    targetAmountCents: Math.round(initial.targetAmount * 100),
    currentAmountCents: Math.round(initial.currentAmount * 100),
    targetMonth: month, targetYear: year, currency: source.currency,
    isPrimary: true, createdAt: timestamp, updatedAt: timestamp,
  }).data;
}

export function withPrimary(goals: readonly Goal[], primaryId?: string, updatedAt?: string) {
  const id = primaryId ?? goals.find((goal) => goal.isPrimary)?.id ?? goals[0]?.id;
  return goals.map((goal) => {
    const isPrimary = goal.id === id;
    return goal.isPrimary === isPrimary ? goal : { ...goal, isPrimary, updatedAt: updatedAt ?? goal.updatedAt };
  });
}
