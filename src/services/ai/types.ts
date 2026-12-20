import type { calculateGoalProgress } from '@/finance/goals';
import type { Currency } from '@/onboarding/model';
import protocol from './intentProtocol.json';

export const maxQuestionLength = protocol.maxQuestionLength;
export const maxReplyLength = 2400;
export type AssistantIntent = keyof typeof protocol.intents;

export type ChatMessage = {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAt: string;
  readonly mode?: 'offline' | 'online' | 'fallback';
};

export type AssistantBudgetCategory = Readonly<{
  name: string;
  actualSpentCents: number;
  budgetLimitCents: number;
}>;

export type AssistantGoal = Readonly<{
  title: string;
  currency: Currency;
  targetAmountCents: number;
  currentAmountCents: number;
  isPrimary: boolean;
  targetMonth: number;
  targetYear: number;
} & ReturnType<typeof calculateGoalProgress>>;

export type FinancialContext = Readonly<{
  displayName: string;
  currency: Currency;
  monthlyIncomeCents: number;
  fixedExpensesCents: number;
  variableExpensesCents: number;
  totalExpensesCents: number;
  remainingBalanceCents: number;
  plannedSavingsCents: number;
  currentSavingsCents: number;
  existingDebtCents?: number;
  monthlyDebtCents?: number;
  financialChallenge?: string;
  incomeSources?: readonly { name: string; monthlyAmountCents: number; frequency: string }[];
  savingsRate: number | null;
  expenseCategories: readonly { name: string; amountCents: number }[];
  budget: Readonly<{
    categories: readonly AssistantBudgetCategory[];
    overBudgetCategories: readonly AssistantBudgetCategory[];
    totalBudgetCents: number;
    totalActualCents: number;
    remainingCents: number;
    isStartingBudget: boolean;
  }> | null;
  goals: readonly AssistantGoal[] | null;
  transactions: readonly { date: string; description: string; category: string; amountCents: number; type: 'income' | 'expense' }[] | null;
}>;

export type ResponseMode = 'offline' | 'online' | 'fallback';
export type ConversationTurn = { readonly role: 'user' | 'assistant'; readonly content: string };
export type AssistantOptions = {
  remoteOptIn: boolean;
  signal?: AbortSignal;
  previousQuestion?: string;
  history?: readonly ConversationTurn[];
};
export type AssistantReply = { content: string; mode: ResponseMode };
export type AssistantProvider = {
  answer: (question: string, context: FinancialContext | null, options?: AssistantOptions) => Promise<string>;
  respond?: (question: string, context: FinancialContext | null, options?: AssistantOptions) => Promise<AssistantReply>;
};
