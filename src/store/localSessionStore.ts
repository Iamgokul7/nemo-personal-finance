import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import {
  firebaseEnabled, firebaseLogout, localDevelopmentAuth, observeIdentity, type AuthIdentity,
} from '@/services/auth/firebaseAuth';

const key = 'nemo.local-session.v1';

type Session = {
  ready: boolean;
  signedIn: boolean;
  busy: boolean;
  identity?: AuthIdentity;
  error?: string;
  needsVerification?: boolean;
  hydrate: (legacyProfile?: boolean, legacyEmail?: string) => Promise<void>;
  retry: (legacyProfile?: boolean, legacyEmail?: string) => Promise<void>;
  setSignedIn: (value: boolean) => Promise<boolean>;
};

let loading: Promise<void> | undefined;
let observing = false;
let unsubscribe: (() => void) | undefined;
let restoreTimeout: ReturnType<typeof setTimeout> | undefined;

/**
 * Multi-account friendly Firebase session store.
 * Every authenticated user (Email, Google, Phone) gets their own isolated workspace
 * keyed by UID — signing into a second account never hits a device-owner lockout.
 */
export const useLocalSession = create<Session>((set, get) => ({
  ready: false,
  signedIn: false,
  busy: false,
  hydrate: (legacyProfile = false) => {
    if (firebaseEnabled) {
      if (observing) return Promise.resolve();
      try {
        observing = true;
        restoreTimeout = setTimeout(() => {
          unsubscribe?.();
          unsubscribe = undefined;
          observing = false;
          set({ ready: true, signedIn: false, error: 'Session restoration timed out. Please retry.' });
        }, 15000);
        unsubscribe = observeIdentity(
          (user) => {
            clearTimeout(restoreTimeout);
            if (!user) {
              set({ ready: true, signedIn: false, identity: undefined, error: undefined, needsVerification: false });
              return;
            }
            set({ ready: true, signedIn: true, identity: user, error: undefined, needsVerification: false });
          },
          () => {
            clearTimeout(restoreTimeout);
            unsubscribe?.();
            unsubscribe = undefined;
            observing = false;
            set({ ready: true, signedIn: false, error: 'Could not restore Firebase session. Please retry.' });
          },
        );
      } catch {
        clearTimeout(restoreTimeout);
        observing = false;
        set({ ready: true, signedIn: false, error: 'Firebase is not configured in this native build.' });
      }
      return Promise.resolve();
    }
    if (!localDevelopmentAuth) {
      set({ ready: true, signedIn: false, error: 'Firebase configuration is required for this build.' });
      return Promise.resolve();
    }
    if (!loading) {
      loading = (async () => {
        try {
          const value = await AsyncStorage.getItem(key);
          set({ ready: true, signedIn: value === null ? legacyProfile : value === 'signed-in', error: undefined });
        } catch {
          set({ ready: true, signedIn: false, error: 'Could not load the local session. Please retry.' });
        } finally {
          loading = undefined;
        }
      })();
    }
    return loading;
  },
  retry: async (legacyProfile = false, legacyEmail = '') => {
    clearTimeout(restoreTimeout);
    unsubscribe?.();
    unsubscribe = undefined;
    observing = false;
    await get().hydrate(legacyProfile, legacyEmail);
  },
  setSignedIn: async (value) => {
    if (get().busy) return false;
    set({ busy: true, error: undefined });
    try {
      if (firebaseEnabled) {
        if (value) return false;
        await firebaseLogout();
        set({ signedIn: false, identity: undefined, ready: true });
      } else if (localDevelopmentAuth) {
        await AsyncStorage.setItem(key, value ? 'signed-in' : 'signed-out');
        set({ signedIn: value, ready: true });
      } else {
        return false;
      }
      return true;
    } catch {
      set({ error: 'Could not update the session. Please retry.' });
      return false;
    } finally {
      set({ busy: false });
    }
  },
}));
