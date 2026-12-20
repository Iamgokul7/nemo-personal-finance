import type { Currency } from '@/onboarding/model';
import { findSubscriptionTransactions, generateFinancialInsights } from '@/finance/insights';
import { formatCurrency } from '@/utils/currency';
import type { AssistantGoal, AssistantIntent, AssistantProvider, FinancialContext } from './types';

const help = 'I can help you understand your income, spending, savings, budget and goals. Try asking how much is left this month.';
const financialSafety = 'I can help explain what’s stored in Nemo, but I’m not a certified financial advisor. For investment, borrowing or tax decisions, consider speaking with a qualified professional.';

function words(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function mentions(question: string, name: string) {
  const term = words(name);
  return term.length > 0 && ` ${question} `.includes(` ${term} `);
}

function detectIntent(question: string, namedGoal: boolean, namedCategory: boolean): AssistantIntent {
  if (/\b(invest\w*|stocks?|shares?|bonds?|crypto\w*|etfs?|loans?|mortgage\w*|borrow\w*|credit cards?|debts?|tax\w*|trading|apr|guaranteed returns?)\b/.test(question)) return 'sensitive';
  if (/^(?:(?:can|could|would) you |please |i want you to )?(create|add|delete|remove|edit|change|set|update|transfer|pay|connect|buy|sell|reset|clear|rename|increase|decrease|record|log|move)\b/.test(question)) return 'change';
  if (/\b(recent|latest|last|last few)\b.*\b(transactions?|payments?|activity|purchases?)\b|\b(transaction history|recent activity)\b/.test(question)) return 'transactions';
  if (/\b(next step|what should i do next|recommend\w*|next financial step)\b/.test(question)) return 'next-step';
  if (/\b(largest|biggest|highest|most)\b.*\b(expense\w*|spend\w*|category|categories)\b|\b(breakdown|distribution)\b.*\b(expense\w*|spend\w*|categor\w*)\b|\b(expense\w*|spend\w*)\b.*\b(breakdown|distribution|by category)\b/.test(question)) return 'category';
  if (/\b(overdue|past due|missed deadline)\b/.test(question)) return 'overdue';
  if (/\b(completed|finished|achieved|reached)\b.*\b(goals?|targets?)\b|\b(goals?|targets?)\b.*\b(completed|finished|achieved|reached|done)\b/.test(question)) return 'completed';
  if (/\b(overspend\w*|overspent|over budget|exceeded|over my budget|spending too much)\b/.test(question)) return 'over-budget';
  if (/\b(safe to spend|can i spend|could i spend|can i afford|left to spend|after (my |planned )?savings|spending money)\b/.test(question)) return 'safe-to-spend';
  if (/\b(required monthly sav(?:ing|ings)|save (?:each|per|every|a) month|save monthly|how much should i save|how much (?:do i|should i|must i|to) (?:need to )?save|need to save)\b/.test(question) &&
      (!/\b(planned|currently|planning)\b/.test(question) || namedGoal || /\bgoals?\b/.test(question))) return 'monthly-saving';
  if (/\bgoals?\b/.test(question) || (namedGoal && /\b(saved|saving|progress|target|status|how|about)\b/.test(question))) return 'goal';
  if (/\b(budget\w*|allocation\w*)\b/.test(question) || (namedCategory && /\b(spent|spend\w*|left|about)\b/.test(question))) return 'budget';
  if (/\b(balance|left|remaining|leftover)\b/.test(question)) return 'balance';
  if (/\b(summary|overview|financial picture|snapshot|finances)\b/.test(question)) return 'summary';
  if (/\b(income|earn\w*|salary)\b/.test(question)) return 'income';
  if (/\b(savings?|saved|saving rate|set aside)\b/.test(question)) return 'savings';
  if (/\b(spend\w*|expenses?|spent|outgoings)\b/.test(question)) return 'spending';
  return 'help';
}

function money(cents: number, currency: Currency) {
  return formatCurrency(cents / 100, currency);
}

function balanceText(cents: number, currency: Currency) {
  return cents < 0
    ? `Expenses exceed income by ${money(-cents, currency)} before planned savings.`
    : `You have ${money(cents, currency)} left after expenses and before planned savings.`;
}

function goalList(goals: readonly AssistantGoal[], status: 'Completed' | 'Overdue') {
  const matching = goals.filter((goal) => goal.status === status);
  if (!matching.length) return `You have no ${status.toLowerCase()} goals.`;
  const items = matching.slice(0, 4).map((goal) => `• ${goal.title}`).join('\n');
  const more = matching.length > 4 ? `\nOpen Goals to see all ${matching.length}.` : '';
  return `${status} goals\n${items}${more}`;
}

export function interpretQuestion(prompt: string, context: FinancialContext | null, previousQuestion?: string) {
  const question = words(prompt);
  const reference = /\b(it|that goal|this goal|that category|this category)\b/.test(question) && previousQuestion
    ? words(previousQuestion) : question;
  const namedGoal = context?.goals
    ?.filter((goal) => mentions(reference, goal.title))
    .sort((left, right) => right.title.length - left.title.length ||
      Number(right.currency === context.currency) - Number(left.currency === context.currency))[0];
  const category = context?.budget?.categories.find((row) => mentions(reference, row.name));
  if (reference !== question && namedGoal && /\b(progress|left|remaining|save|saving|target|when|it)\b/.test(question)) {
    const intent: AssistantIntent = /\b(monthly|each month|per month|should i save)\b/.test(question) ? 'monthly-saving' : 'goal';
    return { intent, namedGoal, category, special: undefined as 'highest-limit' | 'afford-amount' | 'subscriptions' | 'insights' | 'reduce' | 'earning-check' | 'commitments' | undefined, rawPrompt: prompt };
  }
  const special =
    /\b(highest|biggest|largest|top|max|maximum)\b.*\b(limit|allocation|budget|cap)\b|\b(limit|allocation|budget)\b.*\b(highest|biggest|largest|chosen|set)\b/.test(question) ? 'highest-limit' as const :
    /\b(commitments?|emi|repayments?)\b/.test(question) ? 'commitments' as const :
    /\b(afford|buy|purchase)\b.*\d/.test(question) ? 'afford-amount' as const :
    /\b(subscriptions?|recurring|memberships?)\b/.test(question) ? 'subscriptions' as const :
    /\b(insights?|patterns?|highlights?|what stands out)\b/.test(question) ? 'insights' as const :
    /\b(reduce|cut back|lower|trim)\b.*\b(expenses?|spending|costs?)\b/.test(question) ? 'reduce' as const :
    /\b(spending more than i earn|spend more than i earn|living within|deficit)\b/.test(question) ? 'earning-check' as const :
    undefined;
  const intent = detectIntent(question, Boolean(namedGoal), Boolean(category));
  return { intent, namedGoal, category, special, rawPrompt: prompt };
}

export function renderLocalAnswer(
  context: FinancialContext | null,
  { intent, namedGoal, category, special, rawPrompt }: ReturnType<typeof interpretQuestion>,
): string {
  if (intent === 'sensitive') return financialSafety;
  if (intent === 'change') return 'Ask Nemo is read-only. You can make changes in Budget or Goals.';
  if (!context) {
    return intent === 'help' && !special
      ? help
      : 'Finish onboarding to ask about your own income, spending, savings, budget or goals.';
  }

  const { currency, budget, goals } = context;
  const amount = (cents: number) => money(cents, currency);

  if (special === 'commitments') {
    const parts = [`Fixed monthly expenses: ${amount(context.fixedExpensesCents)}`];
    if (context.existingDebtCents && context.existingDebtCents > 0) {
      parts.push(`Existing total debt: ${amount(context.existingDebtCents)}`);
    }
    if (context.monthlyDebtCents && context.monthlyDebtCents > 0) {
      parts.push(`Monthly debt / EMI repayment: ${amount(context.monthlyDebtCents)}`);
    }
    if (context.plannedSavingsCents > 0) {
      parts.push(`Planned monthly savings: ${amount(context.plannedSavingsCents)}`);
    }
    const topCat = [...context.expenseCategories].sort((a, b) => b.amountCents - a.amountCents)[0];
    if (topCat && topCat.amountCents > 0) {
      parts.push(`Largest category: ${topCat.name} (${amount(topCat.amountCents)})`);
    }
    return `Your main monthly commitments:\n• ${parts.join('\n• ')}`;
  }
  if (special === 'highest-limit') {
    const configured = [...(budget?.categories ?? [])].filter(c => c.budgetLimitCents > 0)
      .sort((a, b) => b.budgetLimitCents - a.budgetLimitCents);
    if (!configured.length) {
      return 'You haven’t set a spending limit for any category yet. Open Budget to set monthly limits.';
    }
    const top = configured[0];
    return `Your highest spending limit is ${top.name} at ${amount(top.budgetLimitCents)} per month (${amount(top.actualSpentCents)} spent so far).`;
  }
  if (special === 'afford-amount') {
    const numMatch = (rawPrompt ?? '').replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/);
    if (numMatch) {
      const wantCents = Math.round(Number(numMatch[1]) * 100);
      const safeCents = context.remainingBalanceCents - context.plannedSavingsCents;
      if (wantCents <= safeCents) {
        return `Yes — ${amount(wantCents)} fits comfortably within your ${amount(safeCents)} left after expenses and planned savings, leaving ${amount(safeCents - wantCents)}.`;
      }
      if (wantCents <= context.remainingBalanceCents) {
        return `You could cover ${amount(wantCents)} from your ${amount(context.remainingBalanceCents)} remaining balance, though it would dip into your planned monthly savings of ${amount(context.plannedSavingsCents)}.`;
      }
      return `That exceeds your remaining monthly balance of ${amount(context.remainingBalanceCents)} by ${amount(wantCents - context.remainingBalanceCents)}.`;
    }
  }

  if (special === 'subscriptions') {
    const subs = findSubscriptionTransactions(context);
    if (!subs.length) {
      return 'I haven’t spotted any recurring subscriptions in your recorded transactions yet. Import a bank statement or log recurring bills in Budget.';
    }
    const total = subs.reduce((sum, row) => sum + row.amountCents, 0);
    const list = subs.slice(0, 5).map(row => `• ${row.description}: ${amount(row.amountCents)}`).join('\n');
    return `I found ${subs.length} subscription-like ${subs.length === 1 ? 'charge' : 'charges'} totaling ${amount(total)}:\n${list}`;
  }
  if (special === 'insights') {
    const insights = generateFinancialInsights(context);
    if (!insights.length) return help;
    return insights.map(i => `• ${i.title} — ${i.summary}`).join('\n');
  }
  if (special === 'reduce') {
    const tips: string[] = [];
    if (budget?.overBudgetCategories.length) {
      const top = budget.overBudgetCategories[0];
      tips.push(`${top.name} is ${amount(top.actualSpentCents - top.budgetLimitCents)} over budget.`);
    }
    const biggest = [...context.expenseCategories].filter(c => c.amountCents > 0).sort((a, b) => b.amountCents - a.amountCents)[0];
    if (biggest) tips.push(`Your largest category is ${biggest.name} at ${amount(biggest.amountCents)}.`);
    const subs = findSubscriptionTransactions(context);
    if (subs.length) {
      tips.push(`Review ${subs.length} recurring ${subs.length === 1 ? 'charge' : 'charges'} totaling ${amount(subs.reduce((s, r) => s + r.amountCents, 0))}.`);
    }
    return tips.length ? `Here are concrete places to review:\n${tips.map(t => `• ${t}`).join('\n')}` : help;
  }
  if (special === 'earning-check') {
    return context.remainingBalanceCents < 0
      ? `Yes — your expenses (${amount(context.totalExpensesCents)}) exceed your income (${amount(context.monthlyIncomeCents)}) by ${amount(-context.remainingBalanceCents)}.`
      : `No — you earn ${amount(context.monthlyIncomeCents)} and spend ${amount(context.totalExpensesCents)}, leaving ${amount(context.remainingBalanceCents)} before planned savings.`;
  }

  if (intent === 'help') return help;
  switch (intent) {
    case 'summary': {
      const name = context.displayName.split(/\s+/)[0];
      return `${name ? `${name}, your` : 'Your'} monthly income is ${amount(context.monthlyIncomeCents)} and your monthly expenses are ${amount(context.totalExpensesCents)}. ${balanceText(context.remainingBalanceCents, currency)}`;
    }
    case 'income':
      return `Your recorded income this month is ${amount(context.monthlyIncomeCents)}.`;
    case 'balance':
      return balanceText(context.remainingBalanceCents, currency);
    case 'spending':
      return `Your monthly expenses total ${amount(context.totalExpensesCents)}. Your setup includes ${amount(context.fixedExpensesCents ?? 0)} fixed and ${amount(context.variableExpensesCents ?? 0)} variable expenses, plus recorded expenses.`;
    case 'category': {
      const rows = [...(context.expenseCategories ?? [])].filter(row => row.amountCents > 0).sort((a, b) => b.amountCents - a.amountCents);
      if (!rows.length) return 'No category spending has been recorded yet.';
      return rows.slice(0, 5).map(row => `${row.name}: ${amount(row.amountCents)}`).join('\n') +
        (rows.length > 5 ? '\nOpen Budget for the remaining categories.' : '');
    }
    case 'transactions': {
      if (!context.transactions) return 'I couldn’t read your recent transactions. Open Budget to review them.';
      if (!context.transactions.length) return 'You have no recorded transactions yet.';
      return context.transactions.map(row => `${row.date} · ${row.description} · ${row.type} · ${amount(row.amountCents)}`).join('\n');
    }
    case 'next-step':
      if (context.remainingBalanceCents < 0) return 'Your expenses exceed income. Review your largest spending categories in Budget first.';
      if (budget?.overBudgetCategories.length) return 'Review the categories that are over their allocations in Budget.';
      if (goals?.some(goal => goal.status === 'Overdue')) return 'Review the target dates and remaining amounts of your overdue goals.';
      return 'Review your monthly budget and check that your planned savings fit the amount left after expenses.';
    case 'savings': {
      const rate = context.savingsRate === null ? 'The savings rate is unavailable because monthly income is zero.'
        : context.plannedSavingsCents > context.monthlyIncomeCents ? 'Your planned savings exceed your recorded monthly income.'
        : `Your monthly savings plan is ${context.savingsRate}% of your recorded income.`;
      return `You’ve recorded ${amount(context.currentSavingsCents)} in savings and plan to save ${amount(context.plannedSavingsCents)} each month. ${rate}`;
    }
    case 'safe-to-spend': {
      const left = context.remainingBalanceCents - context.plannedSavingsCents;
      const balance = left < 0 ? `Your expenses and planned savings exceed monthly income by ${amount(-left)}.`
        : `Your snapshot leaves ${amount(left)} after expenses and planned savings.`;
      return `${balance} This estimate uses the amounts you entered. It doesn’t account for upcoming costs you haven’t recorded.`;
    }
    case 'budget':
    case 'over-budget': {
      if (!budget) return 'I couldn’t read your saved budget. Open Budget to check your allocations.';
      if (!budget.categories.length) return 'There are no budget categories to summarize yet.';
      const starting = budget.isStartingBudget ? ' These are starting amounts based on onboarding.' : '';
      if (intent === 'over-budget') {
        if (!budget.overBudgetCategories.length) return `No categories are over their monthly allocations.${starting}`;
        const details = budget.overBudgetCategories.slice(0, 4).map((row) =>
          `• ${row.name} is ${amount(row.actualSpentCents - row.budgetLimitCents)} over its allocation.`).join('\n');
        return `${details}${budget.overBudgetCategories.length > 4 ? '\nOpen Budget to see the remaining categories.' : ''}`;
      }
      if (category) {
        return `${category.name}: ${amount(category.actualSpentCents)} spent and ${amount(category.budgetLimitCents)} allocated.${starting}`;
      }
      const gap = budget.remainingCents < 0 ? `${amount(-budget.remainingCents)} over in total`
        : `${amount(budget.remainingCents)} remaining in total`;
      return `Your category budget is ${amount(budget.totalBudgetCents)}, with ${amount(budget.totalActualCents)} spent and ${gap}.${starting}`;
    }
    case 'goal':
    case 'monthly-saving':
    case 'completed':
    case 'overdue': {
      if (!goals) return 'I couldn’t read your saved goals. Open Goals to check them.';
      if (!goals.length) return 'You don’t have any financial goals saved yet.';
      if (intent === 'completed') return goalList(goals, 'Completed');
      if (intent === 'overdue') return goalList(goals, 'Overdue');
      const goal = namedGoal ?? goals.find((item) => item.isPrimary) ?? goals[0];
      if (intent === 'monthly-saving') {
        if (goal.status === 'Completed') return `Your ${goal.title} goal is complete. No more saving is needed for this goal.`;
        if (goal.monthlySavingCents === null) return `The target month for ${goal.title} has passed. You have ${money(goal.remainingCents, goal.currency)} left to save.`;
        return `To reach ${goal.title} by its target month, your remaining ${money(goal.remainingCents, goal.currency)} works out to about ${money(goal.monthlySavingCents, goal.currency)} per month.`;
      }
      const percent = goal.status === 'Completed' ? 100 : Math.min(99, Math.round(goal.progress * 100));
      return `You’ve saved ${money(goal.currentAmountCents, goal.currency)} of ${money(goal.targetAmountCents, goal.currency)} for ${goal.title} (${percent}% complete). ${money(goal.remainingCents, goal.currency)} remains. Target: ${goal.targetYear}-${String(goal.targetMonth).padStart(2, '0')}. Status: ${goal.status.toLowerCase()}.`;
    }
  }
}

export function answerLocally(prompt: string, context: FinancialContext | null): string {
  return renderLocalAnswer(context, interpretQuestion(prompt, context));
}

export const localAssistant: AssistantProvider = {
  async answer(question, context) {
    return answerLocally(question, context);
  },
};
