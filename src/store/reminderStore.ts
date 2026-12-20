import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { z } from 'zod';

import {
  cancelAllReminders,
  defaultReminderPreferences,
  ensureNotificationPermission,
  syncScheduledReminders,
  type ReminderPreferences,
} from '@/services/notifications/reminderService';
import { useLocalSession } from './localSessionStore';
import { currentProfileScope } from './profileScope';

const prefsSchema = z.object({
  budgetReminders: z.boolean(),
  savingsReminders: z.boolean(),
  spendingAlerts: z.boolean(),
  monthlySummary: z.boolean(),
});

const storageKey = (scope: string) => 'nemo.reminders.v1.' + scope;

type ReminderStore = {
  scope?: string;
  prefs: ReminderPreferences;
  hydrated: boolean;
  busy: boolean;
  error?: string;
  hydrate: () => Promise<void>;
  setPreference: (key: keyof ReminderPreferences, enabled: boolean) => Promise<boolean>;
  resetScope: () => void;
};

export const useReminderStore = create<ReminderStore>((set, get) => ({
  prefs: defaultReminderPreferences,
  hydrated: false,
  busy: false,

  resetScope: () => {
    void cancelAllReminders();
    set({ scope: undefined, prefs: defaultReminderPreferences, hydrated: false, busy: false, error: undefined });
  },

  hydrate: async () => {
    const scope = currentProfileScope();
    if (!scope) {
      set({ scope: undefined, prefs: defaultReminderPreferences, hydrated: true });
      return;
    }
    if (get().scope === scope && get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(storageKey(scope));
      const parsed = raw ? prefsSchema.safeParse(JSON.parse(raw)).data : undefined;
      const prefs = parsed ?? defaultReminderPreferences;
      set({ scope, prefs, hydrated: true, error: undefined });
      await syncScheduledReminders(prefs);
    } catch {
      set({ scope, prefs: defaultReminderPreferences, hydrated: true, error: 'Could not load reminder preferences.' });
    }
  },

  setPreference: async (key, enabled) => {
    const scope = currentProfileScope();
    if (!scope || get().busy) return false;
    set({ busy: true, error: undefined });
    try {
      if (enabled) {
        const granted = await ensureNotificationPermission();
        if (!granted) {
          set({ error: 'Allow notification permission in Android settings to enable reminders.' });
          return false;
        }
      }
      const next: ReminderPreferences = { ...get().prefs, [key]: enabled };
      await AsyncStorage.setItem(storageKey(scope), JSON.stringify(next));
      await syncScheduledReminders(next);
      set({ scope, prefs: next });
      return true;
    } catch {
      set({ error: 'Could not update reminder settings. Please try again.' });
      return false;
    } finally {
      set({ busy: false });
    }
  },
}));

useLocalSession.subscribe((state, previous) => {
  if (state.signedIn !== previous.signedIn || state.identity?.uid !== previous.identity?.uid) {
    useReminderStore.getState().resetScope();
  }
});
