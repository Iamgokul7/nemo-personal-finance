import type { Currency } from '../onboarding/model';
import { monthsUntil, type Goal, type Month } from './goalModel';

type GoalStatus = 'Not started' | 'In progress' | 'Almost there' | 'Completed' | 'Overdue';

export function calculateGoalProgress(
  goal: Pick<Goal, 'targetAmountCents' | 'currentAmountCents' | 'targetMonth' | 'targetYear'>,
  now: Month,
) {
  const target = Number.isSafeInteger(goal.targetAmountCents) ? Math.max(0, goal.targetAmountCents) : 0;
  const saved = Number.isSafeInteger(goal.currentAmountCents) ? Math.max(0, goal.currentAmountCents) : 0;
  const remainingCents = Math.max(0, target - saved);
  const progress = target > 0 ? Math.min(1, saved / target) : 0;
  const months = monthsUntil(goal, now);
  const overdue = months < 0;
  let status: GoalStatus = 'Not started';

  if (progress === 1) status = 'Completed';
  else if (overdue && target > 0) status = 'Overdue';
  else if (progress >= 0.8) status = 'Almost there';
  else if (progress > 0) status = 'In progress';

  const monthlySavingCents = remainingCents === 0 ? 0
    : !Number.isSafeInteger(months) || overdue ? null
    : Math.ceil(remainingCents / Math.max(1, months));

  return { remainingCents, progress, monthlySavingCents, status };
}

export function summarizeGoals(goals: readonly Goal[], currency: Currency, now: Month) {
  let activeCount = 0;
  let targetCents = 0;
  let savedCents = 0;
  let remainingCents = 0;
  let hasOtherCurrencies = false;

  for (const goal of goals) {
    const result = calculateGoalProgress(goal, now);
    if (result.status !== 'Completed') activeCount += 1;
    if (goal.currency !== currency) {
      hasOtherCurrencies = true;
      continue;
    }
    targetCents += goal.targetAmountCents;
    savedCents += goal.currentAmountCents;
    remainingCents += result.remainingCents;
  }

  return { activeCount, targetCents, savedCents, remainingCents, hasOtherCurrencies };
}
