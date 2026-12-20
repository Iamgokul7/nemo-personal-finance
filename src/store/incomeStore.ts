import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { z } from 'zod';

import { useCloudSyncStore } from '@/services/sync/cloudSync';
import { useLocalSession } from './localSessionStore';

export const incomeSourceFrequencies = ['Monthly', 'Bi-weekly', 'Weekly', 'Yearly'] as const;
export type IncomeSourceFrequency = (typeof incomeSourceFrequencies)[number];

export type IncomeSource = {
  readonly id: string;
  readonly name: string;
  readonly amountCents: number;
  readonly frequency: IncomeSourceFrequency;
  readonly updatedAt: string;
};

const incomeSourceSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(60),
  amountCents: z.number().int().positive().max(1_000_000_000_00),
  frequency: z.enum(incomeSourceFrequencies),
  updatedAt: z.string().min(1),
});

const incomeListSchema = z.array(incomeSourceSchema).max(20);

export function normalizeIncomeToMonthlyCents(amountCents: number, frequency: IncomeSourceFrequency): number {
  switch (frequency) {
    case 'Weekly': return Math.round((amountCents * 52) / 12);
    case 'Bi-weekly': return Math.round((amountCents * 26) / 12);
    case 'Yearly': return Math.round(amountCents / 12);
    default: return amountCents;
  }
}

export function totalAdditionalMonthlyIncomeCents(sources: readonly IncomeSource[]): number {
  return sources.reduce((sum, src) => sum + normalizeIncomeToMonthlyCents(src.amountCents, src.frequency), 0);
}

const keyFor = (owner: string) => `nemo.income.v1.${encodeURIComponent(owner)}`;

export async function readStoredIncomeSources(owner: string): Promise<IncomeSource[]> {
  if (!owner) return [];
  try {
    const raw = await AsyncStorage.getItem(keyFor(owner));
    if (!raw) return [];
    const parsed = incomeListSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

type IncomeStoreState = {
  owner?: string;
  sources: IncomeSource[];
  hydrated: boolean;
  busy: boolean;
  load: (owner: string) => Promise<void>;
  addSource: (input: { name: string; amountCents: number; frequency: IncomeSourceFrequency }) => Promise<boolean>;
  updateSource: (id: string, input: { name: string; amountCents: number; frequency: IncomeSourceFrequency }) => Promise<boolean>;
  removeSource: (id: string) => Promise<boolean>;
};

export const useIncomeStore = create<IncomeStoreState>((set, get) => {
  async function persist(owner: string, sources: IncomeSource[]) {
    await AsyncStorage.setItem(keyFor(owner), JSON.stringify(sources));
    const uid = useLocalSession.getState().identity?.uid;
    if (uid) useCloudSyncStore.getState().schedulePush(uid);
  }

  return {
    owner: undefined,
    sources: [],
    hydrated: false,
    busy: false,

    load: async (owner) => {
      if (!owner) return;
      if (get().owner === owner && get().hydrated) return;
      set({ owner, hydrated: false });
      const sources = await readStoredIncomeSources(owner);
      if (get().owner === owner) {
        set({ sources, hydrated: true });
      }
    },

    addSource: async ({ name, amountCents, frequency }) => {
      const { owner, sources, busy } = get();
      const trimmed = name.trim();
      if (!owner || busy || !trimmed || amountCents <= 0 || sources.length >= 20) return false;
      set({ busy: true });
      const next: IncomeSource[] = [
        ...sources,
        {
          id: `inc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: trimmed,
          amountCents,
          frequency,
          updatedAt: new Date().toISOString(),
        },
      ];
      try {
        await persist(owner, next);
        set({ sources: next, busy: false });
        return true;
      } catch {
        set({ busy: false });
        return false;
      }
    },

    updateSource: async (id, { name, amountCents, frequency }) => {
      const { owner, sources, busy } = get();
      const trimmed = name.trim();
      if (!owner || busy || !trimmed || amountCents <= 0) return false;
      set({ busy: true });
      const next = sources.map((src) =>
        src.id === id ? { ...src, name: trimmed, amountCents, frequency, updatedAt: new Date().toISOString() } : src,
      );
      try {
        await persist(owner, next);
        set({ sources: next, busy: false });
        return true;
      } catch {
        set({ busy: false });
        return false;
      }
    },

    removeSource: async (id) => {
      const { owner, sources, busy } = get();
      if (!owner || busy) return false;
      set({ busy: true });
      const next = sources.filter((src) => src.id !== id);
      try {
        await persist(owner, next);
        set({ sources: next, busy: false });
        return true;
      } catch {
        set({ busy: false });
        return false;
      }
    },
  };
});
