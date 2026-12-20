import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import {
  currentMonth, importOnboardingGoal, maxGoals, savedGoalsSchema, validateGoal, withPrimary,
  type Goal, type GoalErrors, type GoalInput, type GoalSource,
} from '@/finance/goalModel';
import { currentProfileScope, profileScope } from './profileScope';
import { useOnboardingStore } from './onboardingStore';

type SaveResult = { ok: true } | { ok: false; errors?: GoalErrors; message?: string };
type GoalStore = {
  goals: Goal[];
  scope?: string;
  hydrated: boolean;
  busy: boolean;
  storageError?: string;
  initializeFromOnboarding: (source: GoalSource) => Promise<void>;
  addGoal: (values: GoalInput) => Promise<SaveResult>;
  updateGoal: (id: string, values: GoalInput) => Promise<SaveResult>;
  deleteGoal: (id: string) => Promise<SaveResult>;
  setPrimaryGoal: (id: string) => Promise<SaveResult>;
  togglePauseGoal: (id: string) => Promise<SaveResult>;
  resetGoals: () => Promise<SaveResult>;
};

const legacyKey = 'nemo.goals.v1';
const keyFor = (scope: string) => 'nemo.goals.v2.' + scope;
let legacyMigration: Promise<unknown> = Promise.resolve();

function readGoals(raw: string) {
  try { return savedGoalsSchema.safeParse(JSON.parse(raw)).data?.goals; }
  catch { return undefined; }
}

export async function readStoredGoals(source: GoalSource) {
  const scope = profileScope(source);
  if (!scope) throw new Error('Profile unavailable');
  const raw = await AsyncStorage.getItem(keyFor(scope));
  if (raw !== null) {
    const goals = readGoals(raw);
    return { exists: true, goals: goals?.every(goal => goal.currency === source.currency) ? goals : undefined };
  }
  // The session guard links the legacy device dataset to its verified owner.
  const migration = legacyMigration.then(async () => {
    const legacy = await AsyncStorage.getItem(legacyKey);
    if (legacy === null) return null;
    const owner = scope.slice(0, scope.lastIndexOf('.'));
    const ownerKey = 'nemo.goals.legacy-owner.v1';
    const claimed = await AsyncStorage.getItem(ownerKey);
    if (currentProfileScope() !== scope || (claimed && claimed !== owner)) return null;
    if (!claimed) await AsyncStorage.setItem(ownerKey, owner);
    return legacy;
  });
  legacyMigration = migration.catch(() => {});
  const legacy = await migration;
  if (legacy === null) return { exists: false, goals: undefined };
  const goals = readGoals(legacy);
  return { exists: true, goals: goals?.filter(goal => goal.currency === source.currency) };
}

function persist(scope: string, goals: readonly Goal[]) {
  return AsyncStorage.setItem(keyFor(scope), JSON.stringify({ version: 1, goals }));
}

export const useGoalStore = create<GoalStore>((set, get) => {
  let generation = 0;
  let sequence = 0;
  let loading: Promise<void> | undefined;
  let writes: Promise<unknown> = Promise.resolve();

  async function save(goals: Goal[]): Promise<SaveResult> {
    const { scope, hydrated, busy } = get();
    if (!scope || scope !== currentProfileScope() || !hydrated || busy) return { ok: false, message: 'Wait for Goals to finish loading or saving.' };
    const version = generation;
    set({ busy: true });
    const write = writes.then(() => persist(scope, goals));
    writes = write.catch(() => {});
    try {
      await write;
      if (version !== generation || scope !== currentProfileScope()) return { ok: false, message: 'Your profile changed.' };
      set({ goals, storageError: undefined });
      return { ok: true };
    } catch {
      return { ok: false, message: 'Nemo could not save your changes. Your previous goals are still in place.' };
    } finally {
      if (version === generation) set({ busy: false });
    }
  }

  return {
    goals: [], hydrated: false, busy: false,
    initializeFromOnboarding: (source) => {
      const scope = profileScope(source);
      if (!scope) return Promise.resolve();
      if (get().scope === scope && get().hydrated) return Promise.resolve();
      if (get().scope === scope && loading) return loading;
      const version = ++generation;
      set({ scope, goals: [], hydrated: false, busy: false, storageError: undefined });
      loading = (async () => {
        try {
          await writes;
          const { exists, goals: saved } = await readStoredGoals(source);
          const initial = importOnboardingGoal(source, new Date().toISOString());
          const goals = withPrimary(exists ? saved ?? [] : initial ? [initial] : []);
          if (version !== generation || profileScope(source) !== scope) return;
          // Record the import decision even after all goals have been deleted.
          if (!exists || saved) {
            const write = writes.then(() => persist(scope, goals));
            writes = write.catch(() => {});
            await write;
          }
          if (version === generation && profileScope(source) === scope) {
            set({ goals, hydrated: true, storageError: exists && !saved
              ? 'Your saved goals could not be read. Existing storage has been kept.' : undefined });
          }
        } catch {
          if (version === generation) set({ storageError: 'Nemo could not open your saved goals. Try again.' });
        } finally {
          if (version === generation) loading = undefined;
        }
      })();
      return loading;
    },
    addGoal: async (values) => {
      const { goals } = get();
      if (values.currency !== useOnboardingStore.getState().snapshot?.currency) return { ok: false, message: 'Choose the active profile currency.' };
      if (goals.length >= maxGoals) return { ok: false, message: 'You have reached the goal limit.' };
      const now = new Date();
      const result = validateGoal(values, goals, currentMonth(now));
      if (!result.values) return { ok: false, errors: result.errors };
      const timestamp = now.toISOString();
      let id: string;
      do { id = 'goal:' + now.getTime() + ':' + sequence++; } while (goals.some(goal => goal.id === id));
      return save([...goals, { ...result.values, id, isPrimary: !goals.length, createdAt: timestamp, updatedAt: timestamp }]);
    },
    updateGoal: async (id, values) => {
      const { goals } = get();
      const existing = goals.find(goal => goal.id === id);
      if (!existing) return { ok: false, message: 'This goal is no longer available.' };
      const now = new Date();
      const result = validateGoal({ ...values, currency: existing.currency }, goals, currentMonth(now), existing);
      if (!result.values) return { ok: false, errors: result.errors };
      const changed = { ...existing, ...result.values, updatedAt: now.toISOString() };
      return save(goals.map(goal => goal.id === id ? changed : goal));
    },
    deleteGoal: async (id) => {
      const { goals } = get();
      if (!goals.some(goal => goal.id === id)) return { ok: false, message: 'This goal is no longer available.' };
      return save(withPrimary(goals.filter(goal => goal.id !== id), undefined, new Date().toISOString()));
    },
    setPrimaryGoal: async (id) => {
      const { goals } = get();
      if (!goals.some(goal => goal.id === id)) return { ok: false, message: 'This goal is no longer available.' };
      return save(withPrimary(goals, id, new Date().toISOString()));
    },
    togglePauseGoal: async (id) => {
      const { goals } = get();
      const target = goals.find(goal => goal.id === id);
      if (!target) return { ok: false, message: 'This goal is no longer available.' };
      const timestamp = new Date().toISOString();
      return save(goals.map(goal => goal.id === id ? { ...goal, paused: !goal.paused, updatedAt: timestamp } : goal));
    },
    resetGoals: () => save([]),
  };
});

