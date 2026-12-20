import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import {
  budgetCents, categoryKey, categoryNameError, maxCustomCategories, mergeBudgetCategories, savedBudgetSchema,
  type BudgetCategory, type BudgetSource, type BudgetState,
} from '@/finance/budgetModel';
import type { Currency } from '@/onboarding/model';

type BudgetStore = BudgetState & {
  source?: BudgetSource;
  hydrated: boolean;
  busy: boolean;
  storageError?: string;
  initializeFromOnboarding: (source: BudgetSource) => Promise<void>;
  updateBudgetLimit: (id: string, cents: number) => Promise<string | undefined>;
  addCategory: (name: string, cents: number, emoji?: string) => Promise<string | undefined>;
  renameCategory: (id: string, name: string) => Promise<string | undefined>;
  removeCategory: (id: string) => Promise<string | undefined>;
  resetBudget: () => Promise<string | undefined>;
};

function storageKey(currency: Currency, profile?: string) {
  return profile
    ? 'nemo.budget.v2.' + encodeURIComponent(profile.trim().toLowerCase()) + '.' + currency
    : `nemo.budget.v1.${currency}`;
}

function decode(raw: string | null) {
  try {
    return raw ? savedBudgetSchema.safeParse(JSON.parse(raw)).data : undefined;
  } catch {
    return undefined;
  }
}

let migration: Promise<unknown> = Promise.resolve();
export function readStoredBudget(currency: Currency, profile?: string) {
  const read = migration.then(async () => {
    const key = storageKey(currency, profile);
    let raw = await AsyncStorage.getItem(key);
    if (raw === null && profile) {
      const legacy = await AsyncStorage.getItem(storageKey(currency));
      const ownerKey = 'nemo.budget.legacy-owner.v1.' + currency;
      const owner = await AsyncStorage.getItem(ownerKey);
      const normalized = profile.trim().toLowerCase();
      if (legacy !== null && (!owner || owner === normalized)) {
        raw = legacy;
        if (decode(legacy)?.currency === currency) {
          await AsyncStorage.setItem(ownerKey, normalized);
          await AsyncStorage.setItem(key, legacy);
        }
      }
    }
    const decoded = decode(raw);
    return { exists: raw !== null, saved: decoded?.currency === currency ? decoded : undefined };
  });
  migration = read.catch(() => {});
  return read;
}

export const useBudgetStore = create<BudgetStore>((set, get) => {
  let initialization: Promise<void> = Promise.resolve();
  let pendingSave: Promise<void> = Promise.resolve();

  async function persist(source: BudgetSource, categories: BudgetCategory[], timestamp: string) {
    // Persist allocations only. Onboarding remains the source of actual spending.
    const allocations = categories.map(({ id, name, budgetLimitCents, isCustom, emoji, createdAt }) => ({
      id, name, budgetLimitCents, isCustom, ...(emoji ? { emoji } : {}), createdAt,
    }));
    await AsyncStorage.setItem(storageKey(source.currency, source.email), JSON.stringify({
      version: 1, currency: source.currency, allocations, lastUpdatedAt: timestamp,
    }));
  }

  async function save(categories: BudgetCategory[]) {
    const { source, hydrated, busy } = get();
    if (!source || !hydrated || busy) return 'Wait for the budget to finish loading or saving.';
    const timestamp = new Date().toISOString();
    set({ busy: true });
    const write = persist(source, categories, timestamp);
    pendingSave = write.catch(() => {});
    try {
      await write;
      set({ categories, lastUpdatedAt: timestamp, storageError: undefined });
    } catch {
      return 'The budget could not be saved. Your previous amounts are still in place.';
    } finally {
      set({ busy: false });
    }
    return undefined;
  }

  return {
    categories: [],
    lastUpdatedAt: null,
    hydrated: false,
    busy: false,
    initializeFromOnboarding: (source) => {
      const load = initialization.then(async () => {
        if (get().source === source && get().hydrated) return;
        set({ source, hydrated: false, storageError: undefined });
        await pendingSave;
        try {
          const { exists, saved } = await readStoredBudget(source.currency, source.email);
          const timestamp = new Date().toISOString();
          const categories = mergeBudgetCategories(source, saved?.allocations ?? [], timestamp);
          if (!exists) await persist(source, categories, timestamp);
          // Keep a damaged record intact until the user makes a new save.
          set({
            categories, hydrated: true, lastUpdatedAt: saved?.lastUpdatedAt ?? (exists ? null : timestamp),
            storageError: exists && !saved ? 'The saved budget could not be read. Starting amounts are shown until you save a change.' : undefined,
          });
        } catch {
          set({ storageError: 'Nemo could not open the saved budget. Try again.' });
        }
      });
      initialization = load;
      return load;
    },
    updateBudgetLimit: (id, cents) => {
      if (!budgetCents.safeParse(cents).success) return Promise.resolve('Enter a valid non-negative amount.');
      const { categories } = get();
      if (!categories.some((row) => row.id === id)) return Promise.resolve('This category is no longer available.');
      return save(categories.map((row) => row.id === id ? { ...row, budgetLimitCents: cents } : row));
    },
    addCategory: (name, cents, emoji) => {
      const { categories } = get();
      const error = categoryNameError(name, categories);
      if (error) return Promise.resolve(error);
      if (!budgetCents.safeParse(cents).success) return Promise.resolve('Enter a valid non-negative amount.');
      if (categories.filter((row) => row.isCustom).length >= maxCustomCategories) {
        return Promise.resolve(`You can add up to ${maxCustomCategories} custom categories.`);
      }
      return save([...categories, {
        id: `custom:${categoryKey(name)}`, name: name.trim(), actualSpentCents: 0, budgetLimitCents: cents,
        isCustom: true, ...(emoji ? { emoji } : {}), createdAt: new Date().toISOString(),
      }]);
    },
    renameCategory: (id, name) => {
      const { categories } = get();
      const row = categories.find(item => item.id === id);
      if (!row?.isCustom) return Promise.resolve('Only custom categories can be renamed.');
      if (row.actualSpentCents) return Promise.resolve('Categories with spending cannot be renamed.');
      const error = categoryNameError(name, categories.filter(item => item.id !== id));
      if (error) return Promise.resolve(error);
      return save(categories.map(item => item.id === id
        ? { ...item, id: 'custom:' + categoryKey(name), name: name.trim() } : item));
    },
    removeCategory: (id) => {
      const { source, categories } = get();
      const category = categories.find((row) => row.id === id);
      if (!source || !category?.isCustom) return Promise.resolve('Only custom categories can be removed.');
      const remaining = categories.filter((row) => row.id !== id);
      return save(mergeBudgetCategories(source, remaining, new Date().toISOString(), categoryKey(category.name)));
    },
    resetBudget: () => {
      const { source } = get();
      if (!source) return Promise.resolve('Open a budget before resetting it.');
      return save(mergeBudgetCategories(source, [], new Date().toISOString()));
    },
  };
});
