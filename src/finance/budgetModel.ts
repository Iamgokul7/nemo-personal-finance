import { z } from 'zod';

import { categories, currencies, type Snapshot } from '../onboarding/model';
import { maxEditableAmountCents } from './money';

export { parseNonNegativeAmountCents as parseBudgetAmount } from './money';

export const maxCategoryNameLength = 60;
export const maxCustomCategories = 50;
// Even with all six standard categories and 50 custom categories, totals fit in safe integer cents.
export const budgetCents = z.number().int().min(0).max(maxEditableAmountCents);

const allocationSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(maxCategoryNameLength),
  budgetLimitCents: budgetCents,
  isCustom: z.boolean(),
  emoji: z.string().max(12).optional(),
  createdAt: z.iso.datetime(),
});

export const CATEGORY_EMOJI_CHOICES = [
  '🍔', '🍕', '☕', '🚗', '⛽', '🏠', '💡', '🛍️', '🎬', '🎮',
  '💊', '🏋️', '📱', '✈️', '🎓', '🎁', '🐾', '💼', '💳', '✨',
] as const;

export function defaultCategoryEmoji(name: string, savedEmoji?: string): string {
  if (savedEmoji) return savedEmoji;
  const lower = name.toLowerCase();
  if (/food|dining|grocer|meal|restaurant/.test(lower)) return '🍔';
  if (/coffee|cafe|tea/.test(lower)) return '☕';
  if (/transport|travel|uber|bus|train|metro|commute/.test(lower)) return '🚗';
  if (/fuel|gas|petrol/.test(lower)) return '⛽';
  if (/bill|rent|home|house|utilit|electric/.test(lower)) return '🏠';
  if (/shop|cloth|mall|amazon/.test(lower)) return '🛍️';
  if (/entertain|movie|film|music|netflix/.test(lower)) return '🎬';
  if (/game|gaming/.test(lower)) return '🎮';
  if (/health|medical|pharmacy|doctor/.test(lower)) return '💊';
  if (/gym|fitness|sport/.test(lower)) return '🏋️';
  if (/sub|phone|internet|wifi|app/.test(lower)) return '📱';
  if (/flight|trip|vacation|holiday/.test(lower)) return '✈️';
  if (/edu|book|course|tuition|school/.test(lower)) return '🎓';
  if (/gift|party/.test(lower)) return '🎁';
  if (/pet|dog|cat/.test(lower)) return '🐾';
  if (/work|office|business/.test(lower)) return '💼';
  if (/card|emi|loan/.test(lower)) return '💳';
  return '✨';
}

type Allocation = z.infer<typeof allocationSchema>;
export type BudgetCategory = Allocation & { actualSpentCents: number };
export type BudgetState = { categories: BudgetCategory[]; lastUpdatedAt: string | null };
export type BudgetSource = Pick<Snapshot, 'currency' | 'expenseCategories'> & Partial<Pick<Snapshot, 'email'>>;

export function categoryKey(name: string) {
  return name.trim().normalize('NFKC').toLowerCase();
}

export const savedBudgetSchema = z.object({
  version: z.literal(1),
  currency: z.enum(currencies),
  allocations: z.array(allocationSchema).max(maxCustomCategories + categories.length).refine((rows) => (
    rows.filter((row) => row.isCustom).length <= maxCustomCategories &&
    new Set(rows.map((row) => row.id)).size === rows.length &&
    new Set(rows.map((row) => categoryKey(row.name))).size === rows.length &&
    rows.every((row) => row.isCustom ? row.id === `custom:${categoryKey(row.name)}` : categories.some((name) => (
      row.name === name && row.id === `standard:${categoryKey(name)}`
    )))
  )),
  lastUpdatedAt: z.iso.datetime(),
});

export function categoryNameError(name: string, rows: readonly BudgetCategory[]) {
  const trimmed = name.trim();
  if (!trimmed) return 'Enter a category name.';
  if (trimmed.length > maxCategoryNameLength) return `Use ${maxCategoryNameLength} characters or fewer.`;
  if (rows.some((row) => categoryKey(row.name) === categoryKey(trimmed))) {
    return 'A category with this name already exists.';
  }
  return undefined;
}

export function mergeBudgetCategories(
  source: BudgetSource, saved: readonly Allocation[], timestamp: string, removedName?: string,
): BudgetCategory[] {
  const actual = new Map(source.expenseCategories.map(({ category, amount }) => [
    categoryKey(category), Math.round(amount * 100),
  ]));
  const existingNames = new Set(saved.map((row) => categoryKey(row.name)));
  const defaultNames = source.expenseCategories.length
    ? source.expenseCategories.map(({ category }) => category)
    : categories;
  const seeded = defaultNames.filter((name) => !existingNames.has(categoryKey(name))).map((name) => {
    const key = categoryKey(name);
    return {
      id: `standard:${key}`, name, isCustom: false, createdAt: timestamp,
      budgetLimitCents: key === removedName ? 0 : actual.get(key) ?? 0,
    };
  });

  return [...saved, ...seeded].map((row) => ({
    ...row, actualSpentCents: actual.get(categoryKey(row.name)) ?? 0,
  }));
}

export function categoryProgress(category: BudgetCategory) {
  const { actualSpentCents, budgetLimitCents } = category;
  return {
    remainingCents: budgetLimitCents - actualSpentCents,
    progress: budgetLimitCents > 0 ? Math.min(1, actualSpentCents / budgetLimitCents) : null,
  };
}

export function summarizeBudget(rows: readonly Pick<BudgetCategory, 'budgetLimitCents' | 'actualSpentCents'>[]) {
  let totalBudgetCents = 0;
  let totalActualCents = 0;
  let overBudgetCount = 0;
  for (const { budgetLimitCents, actualSpentCents } of rows) {
    totalBudgetCents += budgetLimitCents;
    totalActualCents += actualSpentCents;
    if (actualSpentCents > budgetLimitCents) overBudgetCount += 1;
  }
  return { totalBudgetCents, totalActualCents, remainingCents: totalBudgetCents - totalActualCents, overBudgetCount };
}
