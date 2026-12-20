import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { createSnapshot, initialDraft, savedOnboarding, type Draft, type Snapshot, type Step } from '@/onboarding/model';
import { useCloudSyncStore } from '@/services/sync/cloudSync';

const legacyKey = 'nemo.onboarding';
const legacyOwnerKey = 'nemo.firebase-profile-owner.v1';
const keyFor = (uid?: string) => (uid ? `nemo.onboarding.v2.${encodeURIComponent(uid)}` : legacyKey);

type SavedState = Pick<OnboardingState, 'draft' | 'currentStep' | 'onboardingCompleted'>;

type OnboardingState = {
  activeUid?: string;
  draft: Draft;
  currentStep: Step;
  onboardingCompleted: boolean;
  snapshot?: Snapshot;
  ready: boolean;
  storageError?: string;
  hydrate: () => Promise<void>;
  hydrateForUser: (uid?: string) => Promise<void>;
  update: (patch: Partial<Draft>) => void;
  visit: (step: Step) => void;
  complete: () => Promise<boolean>;
  setThemePreference: (theme: Draft['theme']) => Promise<boolean>;
  setAvatarPreference: (avatar: NonNullable<Draft['avatar']>) => Promise<boolean>;
  setDisplayName: (name: string) => Promise<boolean>;
  updateFinancialProfile: (patch: Pick<Partial<Draft>, 'income' | 'incomeFrequency' | 'fixedExpenses' | 'variableExpenses' | 'currentSavings' | 'plannedMonthlySavings' | 'existingDebt' | 'monthlyDebt' | 'financialChallenge'>) => Promise<boolean>;
  reset: () => Promise<void>;
};

const initial = { draft: initialDraft, currentStep: 'welcome' as const, onboardingCompleted: false };
let pendingWrite = Promise.resolve();
let completing = false;
let hydrateGen = 0;

function write(uid: string | undefined, state: SavedState, snapshot?: Snapshot) {
  const { draft, currentStep, onboardingCompleted } = state;
  const payload = JSON.stringify({ version: 1, draft, currentStep, onboardingCompleted, snapshot });
  const targetKey = keyFor(uid);
  const next = pendingWrite.then(() => AsyncStorage.setItem(targetKey, payload));
  pendingWrite = next.catch(() => {});
  if (uid && onboardingCompleted) {
    void next.then(() => { useCloudSyncStore.getState().schedulePush(uid); }).catch(() => {});
  }
  return next;
}

export const useOnboardingStore = create<OnboardingState>((set, get) => {
  function writeDraft() {
    const uid = get().activeUid;
    void write(uid, get()).catch(() => {
      set({ storageError: 'Draft changes could not be saved on this device. Try continuing again.' });
    });
  }

  async function loadStorage(uid: string | undefined) {
    const version = ++hydrateGen;
    set({ ...initial, activeUid: uid, snapshot: undefined, ready: false, storageError: undefined });

    try {
      await pendingWrite;
      let raw = await AsyncStorage.getItem(keyFor(uid));

      // Safe one-time migration from legacy single-owner device key.
      if (uid && raw === null) {
        const owner = await AsyncStorage.getItem(legacyOwnerKey);
        const legacyRaw = await AsyncStorage.getItem(legacyKey);
        if (legacyRaw !== null && owner === uid) {
          raw = legacyRaw;
          await AsyncStorage.setItem(keyFor(uid), legacyRaw);
        } else if (legacyRaw !== null && !owner) {
          await AsyncStorage.setItem(legacyOwnerKey, uid);
          raw = legacyRaw;
          await AsyncStorage.setItem(keyFor(uid), legacyRaw);
        }
      }

      if (version !== hydrateGen) return;

      if (raw) {
        let value: unknown;
        try {
          value = JSON.parse(raw);
        } catch {
          // An unreadable record is treated as a fresh setup with a clear notice.
        }
        const saved = savedOnboarding.safeParse(value);
        if (saved.success) {
          const { draft, currentStep, onboardingCompleted } = saved.data;
          const snapshot = onboardingCompleted ? createSnapshot(draft, true) : undefined;
          set({
            activeUid: uid,
            draft,
            currentStep,
            snapshot,
            onboardingCompleted: Boolean(snapshot),
            ready: true,
            storageError: undefined,
          });
          return;
        }
        set({
          ...initial,
          activeUid: uid,
          snapshot: undefined,
          ready: true,
          storageError: 'Saved setup could not be read. Please complete setup again.',
        });
        return;
      }

      set({ ...initial, activeUid: uid, snapshot: undefined, ready: true, storageError: undefined });
    } catch {
      if (version === hydrateGen) {
        set({ activeUid: uid, ready: false, storageError: 'Nemo could not open local storage. Please try again.' });
      }
    }
  }

  return {
    ...initial,
    activeUid: undefined,
    ready: false,
    hydrate: () => loadStorage(get().activeUid),
    hydrateForUser: async (uid) => {
      if (!uid) {
        ++hydrateGen;
        set({ ...initial, activeUid: undefined, snapshot: undefined, ready: true, storageError: undefined });
        return;
      }
      if (get().activeUid === uid && get().ready) return;
      await loadStorage(uid);
    },
    update: (patch) => {
      if (completing || get().onboardingCompleted) return;
      set((state) => ({ draft: { ...state.draft, ...patch }, storageError: undefined }));
      writeDraft();
    },
    visit: (currentStep) => {
      if (completing || get().onboardingCompleted || get().currentStep === currentStep) return;
      set({ currentStep });
      writeDraft();
    },
    complete: async () => {
      if (completing || get().onboardingCompleted) return false;
      const { draft, activeUid } = get();
      const snapshot = createSnapshot(draft);
      if (!snapshot) return false;
      completing = true;
      const completed = { draft, currentStep: 'review' as const, onboardingCompleted: true };
      try {
        await write(activeUid, completed, snapshot);
        set({ ...completed, snapshot, storageError: undefined });
        return true;
      } catch {
        set({ storageError: 'Nemo could not save your profile. Please try again.' });
        return false;
      } finally {
        completing = false;
      }
    },
    setThemePreference: async (theme) => {
      const { draft, snapshot, currentStep, onboardingCompleted, activeUid } = get();
      if (completing || !onboardingCompleted || !snapshot) return false;
      if (draft.theme === theme) return true;
      completing = true;
      const nextDraft = { ...draft, theme };
      const nextSnapshot = { ...snapshot, theme };
      try {
        await write(activeUid, { draft: nextDraft, currentStep, onboardingCompleted }, nextSnapshot);
        set({ draft: nextDraft, snapshot: nextSnapshot });
        return true;
      } catch {
        return false;
      } finally {
        completing = false;
      }
    },
    setDisplayName: async (name) => {
      const trimmed = name.trim();
      const { draft, snapshot, currentStep, onboardingCompleted, activeUid } = get();
      if (!trimmed || trimmed.length > 100 || completing || !onboardingCompleted || !snapshot) return false;
      completing = true;
      const nextDraft = { ...draft, name: trimmed };
      const nextSnapshot = { ...snapshot, name: trimmed };
      try {
        await write(activeUid, { draft: nextDraft, currentStep, onboardingCompleted }, nextSnapshot);
        set({ draft: nextDraft, snapshot: nextSnapshot });
        return true;
      } catch {
        return false;
      } finally {
        completing = false;
      }
    },
    setAvatarPreference: async (avatar) => {
      const { draft, snapshot, currentStep, onboardingCompleted, activeUid } = get();
      if (completing || !onboardingCompleted || !snapshot) return false;
      if (draft.avatar === avatar) return true;
      completing = true;
      const nextDraft = { ...draft, avatar };
      const nextSnapshot = { ...snapshot, avatar };
      try {
        await write(activeUid, { draft: nextDraft, currentStep, onboardingCompleted }, nextSnapshot);
        set({ draft: nextDraft, snapshot: nextSnapshot });
        return true;
      } catch {
        return false;
      } finally {
        completing = false;
      }
    },
    updateFinancialProfile: async (patch) => {
      const { draft, currentStep, onboardingCompleted, activeUid } = get();
      if (completing || !onboardingCompleted) return false;
      const nextDraft: Draft = { ...draft, ...patch };
      const nextSnapshot = createSnapshot(nextDraft, true);
      if (!nextSnapshot) return false;
      completing = true;
      try {
        await write(activeUid, { draft: nextDraft, currentStep, onboardingCompleted }, nextSnapshot);
        set({ draft: nextDraft, snapshot: nextSnapshot, storageError: undefined });
        return true;
      } catch {
        return false;
      } finally {
        completing = false;
      }
    },
    reset: async () => {
      if (completing) return;
      completing = true;
      const { activeUid } = get();
      try {
        await write(activeUid, initial);
        set({ ...initial, snapshot: undefined, storageError: undefined });
      } catch {
        set({ storageError: 'Nemo could not reset the saved setup. Please try again.' });
      } finally {
        completing = false;
      }
    },
  };
});
