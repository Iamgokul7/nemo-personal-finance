import type { FinancialContext } from '@/services/ai/types';
import { formatCurrency } from '@/utils/currency';

export type FinancialInsight = {
  id: string;
  title: string;
  summary: string;
  prompt: string;
  tone: 'accent' | 'warning' | 'default';
  icon: 'trending-up' | 'alert-circle' | 'repeat' | 'shield' | 'pie-chart';
};

const subscriptionPattern =
  /\b(netflix|spotify|prime|youtube|icloud|google one|apple|hotstar|disney|hulu|gym|fitness|broadband|fiber|wifi|internet|subscription|membership|plan|adobe|chatgpt|gemini|notion|canva|swiggy one|zomato gold)\b/i;

export function findSubscriptionTransactions(context: FinancialContext) {
  const rows = context.transactions?.filter((t) => t.type === 'expense') ?? [];
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = row.description.trim().toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return rows.filter((row) => {
    const key = row.description.trim().toLowerCase();
    return subscriptionPattern.test(row.description) ||
      row.category.toLowerCase().includes('sub') ||
      (counts.get(key) ?? 0) >= 2;
  });
}

export function generateFinancialInsights(context: FinancialContext | null): FinancialInsight[] {
  if (!context) return [];
  const insights: FinancialInsight[] = [];
  const money = (cents: number) => formatCurrency(cents / 100, context.currency);

  if (context.remainingBalanceCents < 0) {
    insights.push({
      id: 'deficit',
      title: 'Spending exceeds income',
      summary: `You're ${money(-context.remainingBalanceCents)} over monthly income before planned savings.`,
      prompt: 'Am I spending more than I earn?',
      tone: 'warning',
      icon: 'alert-circle',
    });
  }

  const overBudget = context.budget?.overBudgetCategories ?? [];
  if (overBudget.length > 0) {
    const top = [...overBudget].sort(
      (a, b) => (b.actualSpentCents - b.budgetLimitCents) - (a.actualSpentCents - a.budgetLimitCents),
    )[0];
    const excess = top.actualSpentCents - top.budgetLimitCents;
    insights.push({
      id: 'over-budget',
      title: `${top.name} is over budget`,
      summary: `${money(excess)} above your ${money(top.budgetLimitCents)} monthly allocation.`,
      prompt: 'Where am I overspending?',
      tone: 'warning',
      icon: 'alert-circle',
    });
  }

  const subs = findSubscriptionTransactions(context);
  if (subs.length > 0) {
    const total = subs.reduce((sum, row) => sum + row.amountCents, 0);
    insights.push({
      id: 'subscriptions',
      title: `${subs.length} recurring ${subs.length === 1 ? 'charge' : 'charges'}`,
      summary: `${money(total)} spotted across subscription-like expenses.`,
      prompt: 'How much am I spending on subscriptions?',
      tone: 'default',
      icon: 'repeat',
    });
  }

  const categories = [...context.expenseCategories]
    .filter((c) => c.amountCents > 0)
    .sort((a, b) => b.amountCents - a.amountCents);
  if (categories.length > 0 && context.totalExpensesCents > 0) {
    const largest = categories[0];
    const share = Math.round((largest.amountCents / context.totalExpensesCents) * 100);
    insights.push({
      id: 'largest-category',
      title: `Largest expense: ${largest.name}`,
      summary: `${money(largest.amountCents)} (${share}% of your recorded monthly spending).`,
      prompt: 'Where am I spending most of my money?',
      tone: 'default',
      icon: 'pie-chart',
    });
  }

  const safe = context.remainingBalanceCents - context.plannedSavingsCents;
  if (safe > 0) {
    insights.push({
      id: 'safe-to-spend',
      title: `${money(safe)} comfortable to spend`,
      summary: 'Left after monthly expenses and your planned savings.',
      prompt: 'How much money do I have left this month?',
      tone: 'accent',
      icon: 'shield',
    });
  }

  const primary = context.goals?.find((g) => g.isPrimary);
  if (primary && primary.status !== 'Completed') {
    const pct = Math.min(99, Math.round(primary.progress * 100));
    insights.push({
      id: 'primary-goal',
      title: `${primary.title} is ${pct}% funded`,
      summary: `${money(primary.remainingCents)} remaining to reach your target.`,
      prompt: 'How is my main goal progressing?',
      tone: 'accent',
      icon: 'trending-up',
    });
  }

  return insights.slice(0, 4);
}
