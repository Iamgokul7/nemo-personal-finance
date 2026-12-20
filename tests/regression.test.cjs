const assert = require('node:assert/strict');
const test = require('node:test');
const { loadTypeScript } = require('./loadTypeScript.cjs');

const { initialDraft } = loadTypeScript('src/onboarding/model.ts');
const {
  compareTargetMonths, formatTargetMonth, formatTargetMonthLabel, getCurrentTargetMonth,
  parseTargetMonth, shiftTargetMonth, validateTargetMonth,
} = loadTypeScript('src/onboarding/targetMonth.ts');
const { getFinancialSnapshot } = loadTypeScript('src/finance/snapshot.ts');
const { categoryProgress, parseBudgetAmount, summarizeBudget } = loadTypeScript('src/finance/budgetModel.ts');
const { calculateGoalProgress, summarizeGoals } = loadTypeScript('src/finance/goals.ts');
const { formatCurrency } = loadTypeScript('src/utils/currency.ts');
const { localAssistant } = loadTypeScript('src/services/ai/localAssistant.ts');
const { createAssistantProvider } = loadTypeScript('src/services/ai/providerSelector.ts');
const { getRemoteEndpoint, getApiBaseUrl, createRemoteGeminiProvider } = loadTypeScript('src/services/ai/remoteGemini.ts');
const { checkAssistantResponse } = loadTypeScript('src/services/ai/responseGuard.ts');

const draft = {
  ...initialDraft, name: 'Nemo demo', email: 'demo@example.test', currency: 'INR',
  income: '50000', fixedExpenses: '15000', variableExpenses: '10000',
  plannedMonthlySavings: '10000', currentSavings: '20000', monthlyDebt: '3500',
  expenseCategories: [{ category: 'Food', amount: '6500' }],
  goalTitle: 'Laptop', goalTarget: '50000', goalSaved: '10000', targetDate: '2099-06',
};

function storageFixture() {
  const records = new Map();
  const writes = [];
  const storage = {
    getItem: async (key) => {
      if (storage.failRead) throw new Error('Mock read failed');
      return records.get(key) ?? null;
    },
    setItem: async (key, value) => {
      if (storage.failWrite) throw new Error('Mock write failed');
      if (storage.writeGate) await storage.writeGate;
      writes.push(key);
      records.set(key, value);
    },
  };
  const sessionMock = {
    useLocalSession: {
      getState: () => ({
        ready: true,
        signedIn: true,
        busy: false,
        identity: { uid: 'test-uid', email: 'demo@example.test', emailVerified: true },
      }),
      subscribe: () => () => {},
    },
  };
  const authMock = { firebaseEnabled: false, localDevelopmentAuth: true };
  const load = (file, extra = {}) => loadTypeScript(file, {
    '@react-native-async-storage/async-storage': storage,
    '@/services/auth/firebaseAuth': authMock,
    '@/store/localSessionStore': sessionMock,
    './localSessionStore': sessionMock,
    ...extra,
  });
  return { records, writes, storage, load, sessionMock, authMock };
}

test('onboarding target month conversion and future-month validation are safe', () => {
  const now = new Date(2026, 11, 17);
  assert.deepEqual(parseTargetMonth('2027-06'), { year: 2027, month: 6 });
  assert.equal(parseTargetMonth('2027-6'), undefined);
  assert.equal(parseTargetMonth('2027-13'), undefined);
  assert.equal(formatTargetMonth({ year: 2027, month: 6 }), '2027-06');
  assert.equal(formatTargetMonthLabel({ year: 2027, month: 6 }), 'June 2027');
  assert.equal(validateTargetMonth('2026-11', now), 'Choose this month or a future month.');
  assert.equal(validateTargetMonth('2026-12', now), undefined);
  assert.equal(validateTargetMonth('2027-01', now), undefined);
  assert.equal(validateTargetMonth('2026-11', now, true), undefined);
  assert.deepEqual(shiftTargetMonth({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftTargetMonth({ year: 2027, month: 1 }, -1), { year: 2026, month: 12 });
  assert.equal(shiftTargetMonth({ year: 9999, month: 12 }, 1), undefined);
  assert.equal(compareTargetMonths(getCurrentTargetMonth(now), { year: 2026, month: 12 }), 0);
});

test('onboarding completion becomes available only after the full snapshot is persisted', async () => {
  const fixture = storageFixture();
  const { useOnboardingStore } = fixture.load('src/store/onboardingStore.ts');
  await useOnboardingStore.getState().hydrate();
  useOnboardingStore.getState().update(draft);

  let releaseWrite;
  fixture.storage.writeGate = new Promise((resolve) => { releaseWrite = resolve; });
  const completion = useOnboardingStore.getState().complete();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(useOnboardingStore.getState().onboardingCompleted, false);
  assert.equal(fixture.records.has('nemo.onboarding'), false);

  releaseWrite();
  assert.equal(await completion, true);
  const stored = JSON.parse(fixture.records.get('nemo.onboarding'));
  assert.equal(stored.onboardingCompleted, true);
  assert.equal(stored.snapshot.name, draft.name);
  assert.equal(stored.snapshot.monthlyIncome, 50000);
  assert.equal(stored.snapshot.fixedExpenses, 15000);
  assert.equal(stored.snapshot.variableExpenses, 10000);
  assert.equal(stored.snapshot.currentSavings, 20000);
  assert.equal(stored.snapshot.goal.title, 'Laptop');
  assert.equal(useOnboardingStore.getState().snapshot.goal.targetDate, '2099-06');
});

async function completeProfile(fixture) {
  const { useOnboardingStore } = fixture.load('src/store/onboardingStore.ts');
  await useOnboardingStore.getState().hydrate();
  useOnboardingStore.getState().update(draft);
  assert.equal(await useOnboardingStore.getState().complete(), true);
  return useOnboardingStore;
}

test('onboarding completion, Home calculations, malformed hydration and read retry', async () => {
  const fixture = storageFixture();
  const { storage, records, load } = fixture;
  await completeProfile(fixture);
  const restored = load('src/store/onboardingStore.ts').useOnboardingStore;
  await restored.getState().hydrate();
  const overview = getFinancialSnapshot(restored.getState().snapshot);
  assert.equal(restored.getState().onboardingCompleted, true);
  assert.equal(overview.name, draft.name);
  assert.equal(overview.currency, draft.currency);
  assert.equal(overview.monthlyIncome, 50000);
  assert.equal(overview.totalExpenses, 25000);
  assert.equal(overview.remainingBalance, 25000);
  assert.equal(overview.savingsRate, 20);
  assert.equal(overview.goal.progress, 20);

  records.set('nemo.onboarding', '{broken');
  const recovered = load('src/store/onboardingStore.ts').useOnboardingStore;
  storage.failRead = true;
  await recovered.getState().hydrate();
  assert.equal(recovered.getState().ready, false);
  storage.failRead = false;
  await recovered.getState().hydrate();
  assert.equal(recovered.getState().ready, true);
  assert.equal(recovered.getState().onboardingCompleted, false);
  assert.ok(recovered.getState().storageError);
  assert.equal(getFinancialSnapshot(recovered.getState().snapshot), undefined);
});

test('Budget and Goals edits, restart, failures, and resets stay in their own records', async () => {
  const fixture = storageFixture();
  const profile = await completeProfile(fixture);
  const snapshot = profile.getState().snapshot;
  const { records, storage, load } = fixture;
  const profileRecord = records.get('nemo.onboarding');
  const scope = encodeURIComponent('development:' + snapshot.email.trim().toLowerCase()) + '.INR';
  const goalsKey = 'nemo.goals.v2.' + scope;
  const profileDeps = {
    '@/store/onboardingStore': { useOnboardingStore: profile },
    './onboardingStore': { useOnboardingStore: profile },
  };

  const freshBudget = () => load('src/store/budgetStore.ts', profileDeps).useBudgetStore.getState;
  const freshGoals = () => load('src/store/goalStore.ts', profileDeps).useGoalStore.getState;
  let budget = freshBudget();
  let goals = freshGoals();
  await budget().initializeFromOnboarding(snapshot);
  await goals().initializeFromOnboarding(snapshot);
  const importedGoal = goals().goals[0];
  const food = budget().categories[0];
  assert.equal(food.actualSpentCents, 650000);
  assert.equal(food.budgetLimitCents, 650000);
  assert.equal(importedGoal.title, 'Laptop');

  const goalRecord = records.get(goalsKey);
  assert.equal(await budget().updateBudgetLimit(food.id, parseBudgetAmount('5000.25')), undefined);
  assert.equal(await budget().addCategory('Coffee', 8000), undefined);
  const coffee = budget().categories.find((row) => row.name === 'Coffee');
  assert.equal(await budget().removeCategory(coffee.id), undefined);
  assert.match(await budget().removeCategory(food.id), /Only custom/);
  assert.match(await budget().addCategory(' food ', 0), /already exists/);
  assert.equal(records.get(goalsKey), goalRecord);
  budget = freshBudget();
  await budget().initializeFromOnboarding(snapshot);
  assert.deepEqual(summarizeBudget(budget().categories), {
    totalBudgetCents: 500025, totalActualCents: 650000, remainingCents: -149975, overBudgetCount: 1,
  });
  const budgetKey = 'nemo.budget.v2.' + encodeURIComponent(snapshot.email.trim().toLowerCase()) + '.INR';
  const budgetRecord = records.get(budgetKey);
  assert.ok(budgetRecord);

  const newGoal = { title: 'Trip', targetAmountCents: 25000, currentAmountCents: 25000, targetMonth: 6, targetYear: 2099, currency: 'INR' };
  assert.equal((await goals().addGoal(newGoal)).ok, true);
  const trip = goals().goals.find((goal) => goal.title === 'Trip');
  assert.equal((await goals().setPrimaryGoal(trip.id)).ok, true);
  assert.equal((await goals().updateGoal(trip.id, { ...newGoal, title: 'Summer trip' })).ok, true);
  goals = freshGoals();
  await goals().initializeFromOnboarding(snapshot);
  assert.equal(goals().goals.length, 2);
  assert.equal(goals().goals.find((goal) => goal.id === trip.id).isPrimary, true);
  assert.equal(summarizeGoals(goals().goals, 'INR', { month: 12, year: 2026 }).targetCents, 5025000);
  assert.equal(calculateGoalProgress(trip, { month: 12, year: 2026 }).status, 'Completed');
  assert.equal(calculateGoalProgress(importedGoal, { month: 7, year: 2099 }).status, 'Overdue');
  assert.equal(calculateGoalProgress(importedGoal, { month: 5, year: 2099 }).monthlySavingCents, 4000000);
  assert.equal((await goals().deleteGoal(trip.id)).ok, true);
  assert.equal(goals().goals[0].isPrimary, true);
  assert.equal(records.get(budgetKey), budgetRecord);

  storage.failWrite = true;
  assert.match(await budget().updateBudgetLimit(food.id, 0), /could not be saved/);
  assert.equal((await goals().deleteGoal(importedGoal.id)).ok, false);
  storage.failWrite = false;
  assert.equal(await budget().updateBudgetLimit(food.id, 0), undefined);
  assert.equal(categoryProgress(budget().categories[0]).progress, null);
  assert.equal((await goals().resetGoals()).ok, true);
  goals = freshGoals();
  await goals().initializeFromOnboarding(snapshot);
  assert.equal(goals().goals.length, 0);
  assert.equal(records.get('nemo.onboarding'), profileRecord);

  records.set(budgetKey, '{invalid');
  records.set(goalsKey, '{invalid');
  budget = freshBudget();
  goals = freshGoals();
  await budget().initializeFromOnboarding(snapshot);
  await goals().initializeFromOnboarding(snapshot);
  assert.ok(budget().hydrated && budget().storageError);
  assert.ok(goals().hydrated && goals().storageError);
  assert.equal(records.get(budgetKey), '{invalid');
  assert.equal(records.get(goalsKey), '{invalid');
});

test('Ask Nemo keeps chat local and rebuilds financial context for each reply', async () => {
  const fixture = storageFixture();
  const profile = await completeProfile(fixture);
  const snapshot = profile.getState().snapshot;
  const { load, records, writes } = fixture;
  const scope = encodeURIComponent('development:' + snapshot.email.trim().toLowerCase()) + '.INR';
  const profileDeps = {
    '@/store/onboardingStore': { useOnboardingStore: profile },
    './onboardingStore': { useOnboardingStore: profile },
  };
  const budgets = load('src/store/budgetStore.ts', profileDeps);
  const goals = load('src/store/goalStore.ts', profileDeps);
  const { readFinancialContext } = load('src/services/ai/context.ts', {
    ...profileDeps,
    '@/store/budgetStore': budgets,
    '@/store/goalStore': goals,
  });
  assert.equal(records.has('nemo.budget.v1.INR'), false);
  const firstContext = await readFinancialContext();
  assert.equal(firstContext.budget.categories[0].actualSpentCents, 650000);
  assert.equal(firstContext.monthlyDebtCents, 350000);
  assert.equal(records.has('nemo.budget.v1.INR'), false);
  assert.equal(records.has('nemo.goals.v1'), false);
  assert.doesNotMatch(JSON.stringify(firstContext), /example\.test/);

  await budgets.useBudgetStore.getState().initializeFromOnboarding(snapshot);
  await goals.useGoalStore.getState().initializeFromOnboarding(snapshot);
  const baseline = new Map(records);
  const { createAssistantStore } = load('src/store/assistantStore.ts', {
    ...profileDeps,
    '@/services/ai': { assistantProvider: localAssistant, readFinancialContext, maxQuestionLength: 500, maxReplyLength: 2400 },
  });
  let get = createAssistantStore().getState;
  await get().hydrate();
  assert.equal(get().remoteOptIn, false);
  assert.equal(await get().sendMessage('   '), false);
  const sent = get().sendMessage('Give me a summary of my finances');
  assert.equal(await get().sendMessage('Give me a summary of my finances'), false);
  assert.equal(await sent, true);
  assert.match(get().messages.at(-1).content, /monthly income.*50,000/);
  assert.equal(await get().sendMessage('What are my biggest financial commitments?'), true);
  assert.match(get().messages.at(-1).content, /3,500/);
  for (const question of ['Delete my goal', 'Should I invest?', 'Should I take a loan?', 'How do I avoid tax?']) {
    assert.equal(await get().sendMessage(question), true);
    assert.match(get().messages.at(-1).content, /read-only|certified financial advisor/);
  }
  const chatKey = 'nemo.assistant.v3.' + scope;
  assert.equal(writes.at(-1), chatKey);
  for (const [key, value] of baseline) assert.equal(records.get(key), value);
  get = createAssistantStore().getState;
  await get().hydrate();
  assert.equal(get().messages.length, 12);

  const budget = budgets.useBudgetStore.getState();
  await budget.updateBudgetLimit(budget.categories[0].id, 500000);
  assert.equal(await get().sendMessage('Where am I overspending?'), true);
  assert.match(get().messages.at(-1).content, /Food.*1,500/);
  assert.equal(await get().clearConversation(), true);
  assert.equal(JSON.parse(records.get(chatKey)).conversations.length, 0);
  assert.deepEqual(get().messages, []);
  records.set(chatKey, '{broken');
  get = createAssistantStore().getState;
  await get().hydrate();
  assert.deepEqual(get().messages, []);
  assert.ok(get().error);
});

test('remote intent selection rejects cleartext in release and falls back on failed or excessive responses', async () => {
  const endpoint = 'https://nemo.example/v1/assistant/intent';
  const devEndpoint = 'http://127.0.0.1:8787/v1/assistant/intent';
  assert.equal(getRemoteEndpoint(devEndpoint), undefined);
  assert.equal(getRemoteEndpoint(devEndpoint, true), devEndpoint);
  assert.equal(getRemoteEndpoint(endpoint), endpoint);
  const context = {
    displayName: 'Private name', currency: 'USD', monthlyIncomeCents: 5000000, totalExpensesCents: 2500000,
    remainingBalanceCents: 2500000, plannedSavingsCents: 1000000, currentSavingsCents: 2000000,
    savingsRate: 20, budget: null, goals: [],
  };
  const requests = [];
  const options = { remoteOptIn: true };
  const fallback = await localAssistant.answer('What is my balance?', context);
  const ok = createAssistantProvider(createRemoteGeminiProvider(endpoint, async (url, request) => {
    requests.push({ url, request });
    return Response.json({ intent: 'spending' });
  }));
  assert.equal(await ok.answer('What is my balance?', context), fallback);
  assert.equal(requests.length, 0);
  assert.match(await ok.answer('What are my outflows?', context, options), /expenses total/);
  assert.deepEqual(JSON.parse(requests[0].request.body), { question: 'what are my outflows' });
  assert.equal(requests[0].request.redirect, 'error');
  assert.equal(requests[0].request.credentials, 'omit');
  const failures = [
    async () => { throw new Error('offline'); },
    async () => new Response(null, { status: 503 }),
    async () => Response.json({ intent: 'not-an-intent' }),
    async () => new Response('x'.repeat(513), { headers: { 'Content-Type': 'application/json' } }),
    async () => new Promise(() => {}),
  ];
  for (const request of failures) {
    const provider = createAssistantProvider(createRemoteGeminiProvider(endpoint, request, 25));
    assert.equal(await provider.answer('What is my balance?', context, options), fallback);
  }

  for (const [currency, mark] of [['INR', '₹'], ['USD', '$'], ['EUR', '€'], ['GBP', '£'], ['AED', 'AED']]) {
    assert.ok(formatCurrency(25000, currency).includes(mark));
  }
});

test('multi-source income normalization, existing debt, and AI response text check guard work cleanly', async () => {
  const fixture = storageFixture();
  const { normalizeIncomeToMonthlyCents, totalAdditionalMonthlyIncomeCents, useIncomeStore } = fixture.load('src/store/incomeStore.ts');
  assert.equal(normalizeIncomeToMonthlyCents(120000, 'Yearly'), 10000);
  assert.equal(normalizeIncomeToMonthlyCents(10000, 'Monthly'), 10000);
  assert.equal(normalizeIncomeToMonthlyCents(1200, 'Weekly'), 5200);
  assert.equal(normalizeIncomeToMonthlyCents(1200, 'Bi-weekly'), 2600);

  await useIncomeStore.getState().load('test-uid');
  assert.equal(await useIncomeStore.getState().addSource({ name: 'Freelance', amountCents: 1500000, frequency: 'Monthly' }), true);
  assert.equal(totalAdditionalMonthlyIncomeCents(useIncomeStore.getState().sources), 1500000);

  assert.equal(getApiBaseUrl('https://nemo-finance-api.onrender.com/v1/assistant/intent'), 'https://nemo-finance-api.onrender.com');
  assert.equal(getApiBaseUrl('http://nemo-finance-api.onrender.com'), undefined);

  const okText = checkAssistantResponse('## Snapshot\n**Safe to spend:** ₹15,000\n- Review dining');
  assert.equal(okText.ok, true);
  assert.equal(okText.text, 'Snapshot\nSafe to spend: ₹15,000\n• Review dining');
  assert.equal(checkAssistantResponse('I have deleted your goal for you.').ok, false);
  assert.equal(checkAssistantResponse('Here is USER_FINANCIAL_CONTEXT').ok, false);
});
