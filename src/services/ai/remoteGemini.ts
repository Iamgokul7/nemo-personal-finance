import protocol from './intentProtocol.json';
import { checkAssistantResponse } from './responseGuard';
import { maxQuestionLength, type AssistantIntent, type ConversationTurn, type FinancialContext } from './types';

export function getApiBaseUrl(value?: string, allowDevelopmentHttp = false): string | undefined {
  const text = value?.trim().replace(/\/+$/, '');
  if (!text) return undefined;
  try {
    const url = new URL(text);
    if (!url.hostname) return undefined;
    if (url.port && (Number(url.port) < 1 || Number(url.port) > 65535)) return undefined;
    const developmentHost = ['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname.toLowerCase());
    const allowedProtocol = url.protocol === 'https:' || (allowDevelopmentHttp && developmentHost && url.protocol === 'http:');
    if (!allowedProtocol) return undefined;
    return `${url.protocol}//${url.host}`;
  } catch {
    return undefined;
  }
}

export function getRemoteEndpoint(value?: string, allowDevelopmentHttp = false) {
  const text = value?.trim();
  if (!text || !/^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?\/[a-zA-Z0-9/-]+$/.test(text)) return undefined;
  try {
    const url = new URL(text);
    if (!url.hostname || url.pathname !== protocol.path) return undefined;
    if (url.port && (Number(url.port) < 1 || Number(url.port) > 65535)) return undefined;
    const developmentHost = ['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname.toLowerCase());
    if (url.protocol === 'https:' || (allowDevelopmentHttp && developmentHost && url.protocol === 'http:')) {
      return text;
    }
  } catch {
    // Leave the assistant offline when configuration cannot be parsed.
  }
  return undefined;
}

function readIntent(response: unknown): AssistantIntent | undefined {
  if (!response || typeof response !== 'object' || Object.keys(response).length !== 1 || !('intent' in response)) {
    return undefined;
  }
  const intent = response.intent;
  return typeof intent === 'string' && Object.prototype.hasOwnProperty.call(protocol.intents, intent)
    ? intent as AssistantIntent
    : undefined;
}

export type RemoteGeminiProvider = {
  classify: (question: string, signal?: AbortSignal) => Promise<AssistantIntent | undefined>;
  chat?: (
    question: string,
    context: FinancialContext,
    history?: readonly ConversationTurn[],
    signal?: AbortSignal,
  ) => Promise<string | undefined>;
};

type IntentFetch = (url: string, options: RequestInit) => Promise<Pick<Response, 'body' | 'ok' | 'headers'>>;

async function readBoundedText(body: Response['body'], maxBytes: number): Promise<string | undefined> {
  if (!body) return undefined;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        void reader.cancel().catch(() => {});
        return undefined;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function readBoundedIntent(body: Response['body']) {
  const raw = await readBoundedText(body, 512);
  if (!raw) return undefined;
  return readIntent(JSON.parse(raw));
}

function stripPiiContext(context: FinancialContext) {
  return {
    firstName: context.displayName.split(/\s+/)[0] || 'User',
    currency: context.currency,
    monthlyIncome: Number((context.monthlyIncomeCents / 100).toFixed(2)),
    fixedExpenses: Number((context.fixedExpensesCents / 100).toFixed(2)),
    variableExpenses: Number((context.variableExpensesCents / 100).toFixed(2)),
    totalExpenses: Number((context.totalExpensesCents / 100).toFixed(2)),
    remainingBalance: Number((context.remainingBalanceCents / 100).toFixed(2)),
    plannedMonthlySavings: Number((context.plannedSavingsCents / 100).toFixed(2)),
    currentSavings: Number((context.currentSavingsCents / 100).toFixed(2)),
    ...(context.existingDebtCents ? { existingDebt: Number((context.existingDebtCents / 100).toFixed(2)) } : {}),
    ...(context.monthlyDebtCents ? { monthlyDebtPayment: Number((context.monthlyDebtCents / 100).toFixed(2)) } : {}),
    ...(context.financialChallenge ? { financialChallenge: context.financialChallenge } : {}),
    ...(context.incomeSources?.length ? {
      incomeSources: context.incomeSources.map((s) => ({
        name: s.name,
        monthlyAmount: Number((s.monthlyAmountCents / 100).toFixed(2)),
        frequency: s.frequency,
      })),
    } : {}),
    savingsRatePercent: context.savingsRate,
    expenseCategories: context.expenseCategories.map((c) => ({
      name: c.name,
      amount: Number((c.amountCents / 100).toFixed(2)),
    })),
    budget: context.budget ? {
      totalBudget: Number((context.budget.totalBudgetCents / 100).toFixed(2)),
      totalSpent: Number((context.budget.totalActualCents / 100).toFixed(2)),
      remaining: Number((context.budget.remainingCents / 100).toFixed(2)),
      overBudgetCategories: context.budget.overBudgetCategories.map((c) => ({
        name: c.name,
        limit: Number((c.budgetLimitCents / 100).toFixed(2)),
        spent: Number((c.actualSpentCents / 100).toFixed(2)),
      })),
      categories: context.budget.categories.map((c) => ({
        name: c.name,
        limit: Number((c.budgetLimitCents / 100).toFixed(2)),
        spent: Number((c.actualSpentCents / 100).toFixed(2)),
      })),
    } : null,
    goals: context.goals?.map((g) => ({
      title: g.title,
      currency: g.currency,
      target: Number((g.targetAmountCents / 100).toFixed(2)),
      saved: Number((g.currentAmountCents / 100).toFixed(2)),
      remaining: Number((g.remainingCents / 100).toFixed(2)),
      targetDate: `${g.targetYear}-${String(g.targetMonth).padStart(2, '0')}`,
      status: g.status,
      requiredMonthlySaving: g.monthlySavingCents !== null ? Number((g.monthlySavingCents / 100).toFixed(2)) : null,
    })) ?? null,
    recentTransactions: context.transactions?.slice(0, 8).map((t) => ({
      date: t.date,
      description: t.description,
      category: t.category,
      type: t.type,
      amount: Number((t.amountCents / 100).toFixed(2)),
    })) ?? null,
  };
}

export function createRemoteGeminiProvider(
  endpoint: string,
  fetchRequest: IntentFetch = fetch,
  timeoutMs = 4000,
  chatEndpoint?: string,
  chatTimeoutMs = 9500,
): RemoteGeminiProvider {
  const provider: RemoteGeminiProvider = {
    async classify(question, signal) {
      const trimmed = question.trim();
      if (!trimmed || trimmed.length > maxQuestionLength || signal?.aborted) return undefined;

      const controller = new AbortController();
      let cancel = () => controller.abort();
      const cancelled = new Promise<undefined>((resolve) => {
        cancel = () => { controller.abort(); resolve(undefined); };
      });
      signal?.addEventListener('abort', cancel);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => {
          resolve(undefined);
          controller.abort();
        }, timeoutMs);
      });
      async function request() {
        const response = await fetchRequest(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'omit',
          redirect: 'error',
          body: JSON.stringify({ question: trimmed }),
          signal: controller.signal,
        });
        const contentType = response.headers.get('content-type')?.split(';')[0].trim();
        if (!response.ok || contentType !== 'application/json') return undefined;
        return readBoundedIntent(response.body);
      }

      try {
        return await Promise.race([request(), deadline, cancelled]);
      } catch {
        return undefined;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        controller.abort();
      }
    },
  };

  if (chatEndpoint) {
    provider.chat = async (question, context, history, signal) => {
      const trimmed = question.trim();
      if (!trimmed || trimmed.length > maxQuestionLength || signal?.aborted) return undefined;

      const controller = new AbortController();
      let cancel = () => controller.abort();
      const cancelled = new Promise<undefined>((resolve) => {
        cancel = () => { controller.abort(); resolve(undefined); };
      });
      signal?.addEventListener('abort', cancel);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => {
          resolve(undefined);
          controller.abort();
        }, chatTimeoutMs);
      });

      async function request() {
        const response = await fetchRequest(chatEndpoint!, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'omit',
          redirect: 'error',
          body: JSON.stringify({
            question: trimmed,
            history: (history ?? []).slice(-6),
            financialContext: stripPiiContext(context),
          }),
          signal: controller.signal,
        });
        const contentType = response.headers.get('content-type')?.split(';')[0].trim();
        if (!response.ok || contentType !== 'application/json') return undefined;
        const raw = await readBoundedText(response.body, 16_384);
        if (!raw) return undefined;
        const parsed = JSON.parse(raw) as { reply?: unknown };
        if (typeof parsed.reply !== 'string') return undefined;
        const checked = checkAssistantResponse(parsed.reply);
        return checked.ok ? checked.text : undefined;
      }

      try {
        return await Promise.race([request(), deadline, cancelled]);
      } catch {
        return undefined;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        controller.abort();
      }
    };
  }

  return provider;
}
