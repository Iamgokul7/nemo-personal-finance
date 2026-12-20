import { currencies, frequencies, type Currency, type Draft, type Step } from './model';

const numberWords: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

const monthNames = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

export function isVoiceConfirmation(spoken: string): boolean {
  return /\b(confirm|confirmed|yes|yeah|yep|yup|correct|next|proceed|continue|okay|ok|sounds good|done|go ahead|looks good|sure|perfect)\b/i.test(
    spoken.trim(),
  );
}

function extractNumericAmount(text: string): number | undefined {
  const normalized = text.toLowerCase().replace(/,/g, '').replace(/[₹$€£]/g, ' ');
  const digitMatch = /(\d+(?:\.\d{1,2})?)\s*(crore|crores|cr|lakh|lakhs|lac|lacs|k|thousand|million|m)?\b/.exec(normalized);
  if (digitMatch) {
    const base = Number(digitMatch[1]);
    if (!Number.isFinite(base)) return undefined;
    const unit = digitMatch[2];
    if (unit === 'crore' || unit === 'crores' || unit === 'cr') return base * 10000000;
    if (unit === 'lakh' || unit === 'lakhs' || unit === 'lac' || unit === 'lacs') return base * 100000;
    if (unit === 'k' || unit === 'thousand') return base * 1000;
    if (unit === 'million' || unit === 'm') return base * 1000000;
    return base;
  }
  const tokens = normalized.split(/[^a-z]+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let found = false;
  for (const token of tokens) {
    if (numberWords[token] !== undefined) {
      current += numberWords[token];
      found = true;
    } else if (token === 'hundred' && current > 0) {
      current *= 100;
    } else if (token === 'thousand' && (current > 0 || found)) {
      total += (current || 1) * 1000;
      current = 0;
    } else if ((token === 'lakh' || token === 'lakhs' || token === 'lac') && (current > 0 || found)) {
      total += (current || 1) * 100000;
      current = 0;
    } else if ((token === 'crore' || token === 'crores') && (current > 0 || found)) {
      total += (current || 1) * 10000000;
      current = 0;
    } else if (found) {
      break;
    }
  }
  if (!found) return undefined;
  return total + current;
}

function formatSpokenAmount(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

/**
 * Returns the next conversational question for the current step & draft state.
 * Enables true Meta-Muse hands-free sub-step turn-taking.
 */
export function nextVoiceQuestion(step: Exclude<Step, 'welcome'>, draft: Draft): {
  prompt: string;
  awaitingConfirm: boolean;
} {
  if (step === 'profile') {
    if (!draft.name.trim()) return { prompt: 'What should I call you?', awaitingConfirm: false };
    return {
      prompt: `Hi ${draft.name.trim()}! You're set to ${draft.currency} in ${draft.theme} mode. Say a currency or theme to change, or say confirm to continue.`,
      awaitingConfirm: true,
    };
  }
  if (step === 'income') {
    if (!draft.income.trim()) {
      return { prompt: 'What is your income amount and frequency? For example, fifty thousand monthly.', awaitingConfirm: false };
    }
    return {
      prompt: `Got it — ${draft.currency} ${draft.income} ${draft.incomeFrequency.toLowerCase()}. Say confirm to continue.`,
      awaitingConfirm: true,
    };
  }
  if (step === 'expenses') {
    if (!draft.fixedExpenses.trim()) {
      return { prompt: 'What are your fixed monthly expenses, like rent and bills?', awaitingConfirm: false };
    }
    if (!draft.variableExpenses.trim()) {
      return { prompt: 'And roughly how much are your variable monthly expenses?', awaitingConfirm: false };
    }
    return {
      prompt: `Fixed ${draft.fixedExpenses} and variable ${draft.variableExpenses}. Say confirm to continue.`,
      awaitingConfirm: true,
    };
  }
  if (step === 'savings') {
    if (!draft.currentSavings.trim()) {
      return { prompt: 'How much do you currently have saved?', awaitingConfirm: false };
    }
    if (!draft.plannedMonthlySavings.trim()) {
      return { prompt: 'How much do you plan to save each month?', awaitingConfirm: false };
    }
    return {
      prompt: `Current savings ${draft.currentSavings}, monthly plan ${draft.plannedMonthlySavings}. Say confirm to continue.`,
      awaitingConfirm: true,
    };
  }
  if (step === 'goal') {
    if (draft.skipGoal) {
      return { prompt: 'Goal skipped for now. Say confirm to review your snapshot.', awaitingConfirm: true };
    }
    if (!draft.goalTitle.trim()) {
      return { prompt: 'What goal are you saving for? Or say skip to set one later.', awaitingConfirm: false };
    }
    if (!draft.goalTarget.trim()) {
      return { prompt: `What is your target amount for ${draft.goalTitle}?`, awaitingConfirm: false };
    }
    if (!draft.goalSaved.trim()) {
      return { prompt: `How much have you already saved toward ${draft.goalTitle}? You can say zero.`, awaitingConfirm: false };
    }
    if (!draft.targetDate.trim()) {
      return { prompt: 'Which month and year do you want to reach it? Like June 2027.', awaitingConfirm: false };
    }
    return {
      prompt: `${draft.goalTitle}, target ${draft.currency} ${draft.goalTarget}, already saved ${draft.goalSaved}, by ${draft.targetDate}. Say confirm to review.`,
      awaitingConfirm: true,
    };
  }
  return {
    prompt: 'Everything is ready! Say confirm to open your dashboard.',
    awaitingConfirm: true,
  };
}

export type VoiceParseResult = {
  patch: Partial<Draft>;
  summary?: string;
  confirmed?: boolean;
};

export function parseOnboardingSpeech(step: Exclude<Step, 'welcome'>, spoken: string, draft: Draft): VoiceParseResult {
  const clean = spoken.trim();
  const lower = clean.toLowerCase();
  if (!clean) return { patch: {} };

  if (step === 'profile') {
    const patch: Partial<Draft> = {};
    const notes: string[] = [];
    const currencyMap: [RegExp, Currency][] = [
      [/\b(inr|rupee|rupees|rs)\b/, 'INR'],
      [/\b(usd|dollar|dollars)\b/, 'USD'],
      [/\b(eur|euro|euros)\b/, 'EUR'],
      [/\b(gbp|pound|pounds)\b/, 'GBP'],
      [/\b(aed|dirham|dirhams)\b/, 'AED'],
    ];
    for (const [pattern, code] of currencyMap) {
      if (pattern.test(lower)) {
        patch.currency = code;
        notes.push(code);
        break;
      }
    }
    if (/\blight\b/.test(lower)) { patch.theme = 'light'; notes.push('Light theme'); }
    else if (/\bdark\b/.test(lower)) { patch.theme = 'dark'; notes.push('Dark theme'); }

    const isOnlyMeta = Boolean(patch.currency || patch.theme) && clean.split(/\s+/).length <= 3;
    if (!isOnlyMeta && !isVoiceConfirmation(clean)) {
      const nameMatch = /(?:my name is|i am|i'm|call me)\s+([a-z][a-z\s'-]{0,36})/i.exec(clean);
      const candidate = nameMatch
        ? nameMatch[1].replace(/\b(and|currency|theme|light|dark|rupees?|dollars?|euros?|pounds?|dirhams?|inr|usd|eur|gbp|aed)\b.*$/i, '').trim()
        : !currencies.some((code) => lower === code.toLowerCase()) && clean.split(/\s+/).length <= 3
          ? clean.replace(/[.,!?]/g, '').trim()
          : '';
      // Strictly reject numbers / currency digits so spoken amounts are never saved as a name
      if (candidate && /[a-zA-Z]{2,}/.test(candidate) && !/\d/.test(candidate)) {
        patch.name = candidate.charAt(0).toUpperCase() + candidate.slice(1);
        notes.unshift(patch.name);
      }
    }
    if (Object.keys(patch).length === 0 && isVoiceConfirmation(clean) && draft.name.trim()) {
      return { patch: {}, confirmed: true, summary: 'Confirmed!' };
    }
    return { patch, summary: notes.length ? `Updated: ${notes.join(' · ')}` : undefined };
  }

  if (step === 'income') {
    const patch: Partial<Draft> = {};
    const notes: string[] = [];
    const amount = extractNumericAmount(clean);
    if (amount !== undefined && amount > 0) {
      patch.income = formatSpokenAmount(amount);
      notes.push(`${draft.currency} ${patch.income}`);
    }
    const matchedFreq = frequencies.find((freq) => lower.includes(freq.toLowerCase().slice(0, 4)));
    if (matchedFreq) {
      patch.incomeFrequency = matchedFreq;
      notes.push(matchedFreq);
    } else if (/\b(month|per month)\b/.test(lower)) {
      patch.incomeFrequency = 'Monthly'; notes.push('Monthly');
    } else if (/\b(week|per week)\b/.test(lower)) {
      patch.incomeFrequency = 'Weekly'; notes.push('Weekly');
    } else if (/\b(year|annual|annually)\b/.test(lower)) {
      patch.incomeFrequency = 'Yearly'; notes.push('Yearly');
    }
    if (Object.keys(patch).length === 0 && isVoiceConfirmation(clean) && draft.income.trim()) {
      return { patch: {}, confirmed: true, summary: 'Confirmed!' };
    }
    return { patch, summary: notes.length ? `Heard: ${notes.join(' · ')}` : undefined };
  }

  if (step === 'expenses') {
    const patch: Partial<Draft> = {};
    const notes: string[] = [];
    const fixedMatch = /fixed[^0-9a-z]*([0-9][0-9,.]*\s*(?:crore|cr|lakh|lakhs|k|thousand)?)/i.exec(lower);
    const variableMatch = /variable[^0-9a-z]*([0-9][0-9,.]*\s*(?:crore|cr|lakh|lakhs|k|thousand)?)/i.exec(lower);
    if (fixedMatch) {
      const value = extractNumericAmount(fixedMatch[1]);
      if (value !== undefined) { patch.fixedExpenses = formatSpokenAmount(value); notes.push(`Fixed ${patch.fixedExpenses}`); }
    }
    if (variableMatch) {
      const value = extractNumericAmount(variableMatch[1]);
      if (value !== undefined) { patch.variableExpenses = formatSpokenAmount(value); notes.push(`Variable ${patch.variableExpenses}`); }
    }
    if (!fixedMatch && !variableMatch) {
      const value = extractNumericAmount(clean);
      if (value !== undefined) {
        if (!draft.fixedExpenses.trim() && !/\bvariable|other|daily|shopping|food\b/.test(lower)) {
          patch.fixedExpenses = formatSpokenAmount(value);
          notes.push(`Fixed ${patch.fixedExpenses}`);
        } else {
          patch.variableExpenses = formatSpokenAmount(value);
          notes.push(`Variable ${patch.variableExpenses}`);
        }
      }
    }
    if (Object.keys(patch).length === 0 && isVoiceConfirmation(clean) && draft.fixedExpenses.trim() && draft.variableExpenses.trim()) {
      return { patch: {}, confirmed: true, summary: 'Confirmed!' };
    }
    return { patch, summary: notes.length ? `Heard: ${notes.join(' · ')}` : undefined };
  }

  if (step === 'savings') {
    const patch: Partial<Draft> = {};
    const notes: string[] = [];
    const currentMatch = /current(?:ly)?[^0-9]*([0-9][0-9,.]*\s*(?:crore|cr|lakh|lakhs|k|thousand)?)/i.exec(lower);
    const monthlyMatch = /(?:monthly|each month|per month|plan(?:ned)?)[^0-9]*([0-9][0-9,.]*\s*(?:crore|cr|lakh|lakhs|k|thousand)?)/i.exec(lower);
    if (currentMatch) {
      const value = extractNumericAmount(currentMatch[1]);
      if (value !== undefined) { patch.currentSavings = formatSpokenAmount(value); notes.push(`Current ${patch.currentSavings}`); }
    }
    if (monthlyMatch) {
      const value = extractNumericAmount(monthlyMatch[1]);
      if (value !== undefined) { patch.plannedMonthlySavings = formatSpokenAmount(value); notes.push(`Monthly ${patch.plannedMonthlySavings}`); }
    }
    if (!currentMatch && !monthlyMatch) {
      const value = extractNumericAmount(clean);
      if (value !== undefined) {
        if (!draft.currentSavings.trim() && !/\bmonth|monthly|plan\b/.test(lower)) {
          patch.currentSavings = formatSpokenAmount(value);
          notes.push(`Current ${patch.currentSavings}`);
        } else {
          patch.plannedMonthlySavings = formatSpokenAmount(value);
          notes.push(`Monthly ${patch.plannedMonthlySavings}`);
        }
      }
    }
    if (Object.keys(patch).length === 0 && isVoiceConfirmation(clean) && draft.currentSavings.trim() && draft.plannedMonthlySavings.trim()) {
      return { patch: {}, confirmed: true, summary: 'Confirmed!' };
    }
    return { patch, summary: notes.length ? `Heard: ${notes.join(' · ')}` : undefined };
  }

  if (step === 'goal') {
    if (/\b(skip|later|no goal|not now|decide later|none for now)\b/i.test(lower)) {
      return { patch: { skipGoal: true }, confirmed: true, summary: 'Skipped goal — you can add one later.' };
    }
    const patch: Partial<Draft> = {};
    const notes: string[] = [];
    const saidZero = /\b(zero|none|nothing|nil)\b/i.test(lower);
    const amount = extractNumericAmount(clean);

    const yearMatch = /\b(20\d{2})\b/.exec(lower);
    const monthIndex = monthNames.findIndex((name) => lower.includes(name));
    if (monthIndex >= 0) {
      const now = new Date();
      const year = yearMatch
        ? Number(yearMatch[1])
        : monthIndex < now.getMonth()
          ? now.getFullYear() + 1
          : now.getFullYear();
      patch.targetDate = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      patch.skipGoal = false;
      notes.push(patch.targetDate);
    }

    // Distinguish target amount vs already-saved amount cleanly!
    const isOnlyYear = yearMatch && amount !== undefined && String(amount) === yearMatch[1] && monthIndex >= 0;
    if (!isOnlyYear && (amount !== undefined || saidZero)) {
      const val = amount ?? 0;
      const explicitSaved = /\b(already|saved|have|currently)\b/i.test(lower);
      if ((!draft.goalTarget.trim() && !explicitSaved) && val > 0) {
        patch.goalTarget = formatSpokenAmount(val);
        patch.skipGoal = false;
        notes.push(`Target ${patch.goalTarget}`);
      } else if (!draft.goalSaved.trim() || explicitSaved) {
        patch.goalSaved = formatSpokenAmount(val);
        patch.skipGoal = false;
        notes.push(`Saved ${patch.goalSaved}`);
      } else if (val > 0) {
        patch.goalTarget = formatSpokenAmount(val);
        patch.skipGoal = false;
        notes.push(`Target ${patch.goalTarget}`);
      }
    }

    if (!isVoiceConfirmation(clean) && !saidZero && !draft.goalTitle.trim()) {
      const titleCandidate = clean
        .split(/\b(?:for|by|of|target|in|saving)\b/i)[0]
        .replace(/^(?:buy|save for|my goal is|i want to)\s+/i, '')
        .replace(/[.,!?]/g, '')
        .trim();
      const isOnlyDateOrNum = !/[a-zA-Z]{2,}/.test(titleCandidate) || /^\d[\d,.\s]*$/.test(titleCandidate) || monthNames.some((m) => titleCandidate.toLowerCase().startsWith(m));
      if (titleCandidate && !isOnlyDateOrNum && titleCandidate.length <= 60) {
        patch.goalTitle = titleCandidate.charAt(0).toUpperCase() + titleCandidate.slice(1);
        patch.skipGoal = false;
        notes.unshift(patch.goalTitle);
      }
    }

    if (
      Object.keys(patch).length === 0 &&
      isVoiceConfirmation(clean) &&
      (draft.skipGoal || (draft.goalTitle.trim() && draft.goalTarget.trim() && draft.goalSaved.trim() && draft.targetDate.trim()))
    ) {
      return { patch: {}, confirmed: true, summary: 'Confirmed!' };
    }
    return { patch, summary: notes.length ? `Heard: ${notes.join(' · ')}` : undefined };
  }

  if (step === 'review' && isVoiceConfirmation(clean)) {
    return { patch: {}, confirmed: true, summary: 'Opening Nemo…' };
  }

  return { patch: {} };
}
