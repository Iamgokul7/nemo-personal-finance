import { firebaseEnabled, localDevelopmentAuth } from '@/services/auth/firebaseAuth';
import { useLocalSession } from './localSessionStore';
import { useOnboardingStore } from './onboardingStore';
import type { Currency } from '@/onboarding/model';

// Firebase UID is the ownership boundary. Email is only a development fallback.
export function profileScope(source?: { email: string; currency: Currency }) {
  const session = useLocalSession.getState();
  if (!source || !session.signedIn || !source.email.trim()) return undefined;
  const owner = firebaseEnabled
    ? session.identity?.uid && 'firebase:' + session.identity.uid
    : localDevelopmentAuth && 'development:' + source.email.trim().toLowerCase();
  return owner ? encodeURIComponent(owner) + '.' + source.currency : undefined;
}

export function currentProfileScope() {
  const { onboardingCompleted, snapshot } = useOnboardingStore.getState();
  return onboardingCompleted ? profileScope(snapshot) : undefined;
}
