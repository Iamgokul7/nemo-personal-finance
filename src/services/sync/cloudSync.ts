import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { getApiBaseUrl } from '@/services/ai/remoteGemini';
import { getFirebaseIdToken } from '@/services/auth/firebaseAuth';

export type CloudSyncStatus = 'unconfigured' | 'idle' | 'syncing' | 'synced' | 'offline';

export type CloudWorkspacePayload = {
  profile: Record<string, unknown> | null;
  incomeSources: unknown[];
  budgets: Record<string, unknown>;
  transactions: Record<string, unknown>;
  goals: Record<string, unknown>;
  conversations: Record<string, unknown>;
  updatedAt: string;
};

type CloudSyncState = {
  status: CloudSyncStatus;
  lastSyncedAt?: string;
  error?: string;
  pullWorkspace: (uid?: string) => Promise<boolean>;
  pushWorkspace: (uid?: string) => Promise<boolean>;
  schedulePush: (uid?: string) => void;
};

const allowDevHttp = typeof __DEV__ !== 'undefined' && __DEV__;
const configuredUrl = process.env.EXPO_PUBLIC_NEMO_API_URL || process.env.EXPO_PUBLIC_NEMO_ASSISTANT_URL;
export const cloudApiBaseUrl = getApiBaseUrl(configuredUrl, allowDevHttp);
export const cloudSyncConfigured = Boolean(cloudApiBaseUrl);

const syncMetaKey = (uid: string) => `nemo.cloud-sync-meta.v1.${encodeURIComponent(uid)}`;
const onboardingKey = (uid: string) => `nemo.onboarding.v2.${encodeURIComponent(uid)}`;
const incomeKey = (uid: string) => `nemo.income.v1.${encodeURIComponent(uid)}`;

function parseSafe(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function readPrefixedKeys(prefixes: string[]): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  const keys = await AsyncStorage.getAllKeys();
  const matching = keys.filter((key) => prefixes.some((prefix) => key.startsWith(prefix)));
  if (!matching.length) return result;
  const entries = await AsyncStorage.multiGet(matching);
  for (const [key, raw] of entries) {
    const parsed = parseSafe(raw);
    if (parsed !== null) result[key] = parsed;
  }
  return result;
}

export async function buildLocalWorkspacePayload(uid: string): Promise<CloudWorkspacePayload> {
  const profileRaw = await AsyncStorage.getItem(onboardingKey(uid));
  const profile = parseSafe(profileRaw) as Record<string, unknown> | null;
  const email = typeof (profile?.draft as Record<string, unknown> | undefined)?.email === 'string'
    ? String((profile?.draft as Record<string, unknown>).email).trim().toLowerCase()
    : '';
  const encodedUidScope = encodeURIComponent(`firebase:${uid}`);
  const encodedEmail = email ? encodeURIComponent(email) : '';

  const incomeRaw = await AsyncStorage.getItem(incomeKey(uid));
  const incomeParsed = parseSafe(incomeRaw);
  const incomeSources = Array.isArray(incomeParsed) ? incomeParsed : [];

  const budgetPrefixes = encodedEmail ? [`nemo.budget.v2.${encodedEmail}.`] : [];
  const txPrefixes = encodedEmail ? [`nemo.transactions.v1.${encodedEmail}.`] : [];
  const goalPrefixes = [`nemo.goals.v2.${encodedUidScope}.`];
  const chatPrefixes = [`nemo.assistant.v3.${encodedUidScope}.`];

  const [budgets, transactions, goals, conversations] = await Promise.all([
    budgetPrefixes.length ? readPrefixedKeys(budgetPrefixes) : Promise.resolve({}),
    txPrefixes.length ? readPrefixedKeys(txPrefixes) : Promise.resolve({}),
    readPrefixedKeys(goalPrefixes),
    readPrefixedKeys(chatPrefixes),
  ]);

  return {
    profile,
    incomeSources,
    budgets,
    transactions,
    goals,
    conversations,
    updatedAt: new Date().toISOString(),
  };
}

export async function applyCloudWorkspaceLocally(uid: string, workspace: CloudWorkspacePayload): Promise<boolean> {
  const writes: [string, string][] = [];
  if (workspace.profile && typeof workspace.profile === 'object') {
    writes.push([onboardingKey(uid), JSON.stringify(workspace.profile)]);
  }
  if (Array.isArray(workspace.incomeSources)) {
    writes.push([incomeKey(uid), JSON.stringify(workspace.incomeSources)]);
  }
  for (const map of [workspace.budgets, workspace.transactions, workspace.goals, workspace.conversations]) {
    if (!map || typeof map !== 'object') continue;
    for (const [key, value] of Object.entries(map)) {
      if (key.startsWith('nemo.') && value !== undefined) {
        writes.push([key, JSON.stringify(value)]);
      }
    }
  }
  if (!writes.length) return false;
  await AsyncStorage.multiSet(writes);
  await AsyncStorage.setItem(syncMetaKey(uid), JSON.stringify({ updatedAt: workspace.updatedAt }));
  return true;
}

let debounceTimer: ReturnType<typeof setTimeout> | undefined;

export const useCloudSyncStore = create<CloudSyncState>((set, get) => ({
  status: cloudSyncConfigured ? 'idle' : 'unconfigured',
  lastSyncedAt: undefined,
  error: undefined,

  pullWorkspace: async (uid) => {
    if (!cloudApiBaseUrl || !uid) return false;
    const token = await getFirebaseIdToken();
    if (!token) return false;
    set({ status: 'syncing', error: undefined });
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(`${cloudApiBaseUrl}/v1/sync/workspace`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) {
        set({ status: 'offline', error: 'Cloud server unavailable — working offline.' });
        return false;
      }
      const data = (await response.json()) as { workspace?: CloudWorkspacePayload | null };
      const cloud = data.workspace;
      if (!cloud || !cloud.updatedAt) {
        set({ status: 'synced', lastSyncedAt: new Date().toISOString(), error: undefined });
        return false;
      }
      const localProfile = await AsyncStorage.getItem(onboardingKey(uid));
      const localMeta = parseSafe(await AsyncStorage.getItem(syncMetaKey(uid))) as { updatedAt?: string } | null;
      const shouldApply = !localProfile || !localMeta?.updatedAt || cloud.updatedAt > localMeta.updatedAt;
      if (shouldApply) {
        await applyCloudWorkspaceLocally(uid, cloud);
      }
      set({ status: 'synced', lastSyncedAt: cloud.updatedAt, error: undefined });
      return shouldApply;
    } catch {
      set({ status: 'offline', error: 'Offline — changes stay saved on device.' });
      return false;
    }
  },

  pushWorkspace: async (uid) => {
    if (!cloudApiBaseUrl || !uid) return false;
    const token = await getFirebaseIdToken();
    if (!token) return false;
    set({ status: 'syncing', error: undefined });
    try {
      const payload = await buildLocalWorkspacePayload(uid);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const response = await fetch(`${cloudApiBaseUrl}/v1/sync/workspace`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) {
        set({ status: 'offline', error: 'Could not sync now — saved locally.' });
        return false;
      }
      const saved = (await response.json()) as { updatedAt?: string };
      const stamp = saved.updatedAt ?? payload.updatedAt;
      await AsyncStorage.setItem(syncMetaKey(uid), JSON.stringify({ updatedAt: stamp }));
      set({ status: 'synced', lastSyncedAt: stamp, error: undefined });
      return true;
    } catch {
      set({ status: 'offline', error: 'Offline — saved on device.' });
      return false;
    }
  },

  schedulePush: (uid) => {
    if (!cloudApiBaseUrl || !uid) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      void get().pushWorkspace(uid);
    }, 1500);
  },
}));
