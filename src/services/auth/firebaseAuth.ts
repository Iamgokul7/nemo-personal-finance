export const firebaseEnabled = process.env.EXPO_PUBLIC_FIREBASE_ENABLED === 'true';
export const localDevelopmentAuth = !firebaseEnabled && typeof __DEV__ !== 'undefined' && __DEV__;
export type AuthIdentity = { uid: string; email: string | null; emailVerified: boolean; displayName?: string | null };
export type PhoneChallenge = { confirm: (code: string) => Promise<unknown> };
function nativeAuth() {
  const api = require('@react-native-firebase/auth') as typeof import('@react-native-firebase/auth');
  return { api, auth: api.getAuth() };
}
export function observeIdentity(next: (user: AuthIdentity | null) => void, fail: () => void) {
  const { api, auth } = nativeAuth();
  return api.onAuthStateChanged(auth, user => next(user ? {
    uid: user.uid, email: user.email, emailVerified: user.emailVerified, displayName: user.displayName,
  } : null), fail);
}
export async function sendVerification() {
  const { api, auth } = nativeAuth();
  if (!auth.currentUser) throw new Error('No active session');
  await api.sendEmailVerification(auth.currentUser);
}
export async function refreshIdentity() {
  const { api, auth } = nativeAuth();
  if (!auth.currentUser) throw new Error('No active session');
  await api.reload(auth.currentUser);
}
export async function emailLogin(email: string, password: string, signup: boolean) {
  const { api, auth } = nativeAuth();
  if (signup) await api.createUserWithEmailAndPassword(auth, email, password);
  else await api.signInWithEmailAndPassword(auth, email, password);
}
export async function resetPassword(email: string) {
  const { api, auth } = nativeAuth(); await api.sendPasswordResetEmail(auth, email);
}
export async function googleLogin() {
  const { GoogleSignin, isSuccessResponse } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (!webClientId) throw new Error('Google OAuth is not configured.');
  GoogleSignin.configure({ webClientId });
  await GoogleSignin.hasPlayServices();
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result) || !result.data.idToken) throw { code: 'auth/cancelled' };
  const { api, auth } = nativeAuth();
  await api.signInWithCredential(auth, api.GoogleAuthProvider.credential(result.data.idToken));
}
export async function phoneLogin(phone: string): Promise<PhoneChallenge> {
  const { api, auth } = nativeAuth(); return api.signInWithPhoneNumber(auth, phone);
}
export async function firebaseLogout() {
  const { api, auth } = nativeAuth(); await api.signOut(auth);
}
export async function getFirebaseIdToken(): Promise<string | undefined> {
  if (!firebaseEnabled) return undefined;
  try {
    const { auth } = nativeAuth();
    if (!auth.currentUser) return undefined;
    return await auth.currentUser.getIdToken();
  } catch {
    return undefined;
  }
}
export function isAuthCancelled(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  return /cancel|12501/i.test(code);
}
export function authError(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (/cancel|12501/i.test(code)) return 'Sign-in was cancelled.';
  if (/network|offline/i.test(code)) return 'Network unavailable. Check your connection and retry.';
  if (/too-many|rate|quota/i.test(code)) return 'Too many attempts. Please try again later.';
  if (/app-not-authorized|invalid-app-credential|missing-client-identifier|captcha|operation-not-allowed|configuration|17093/i.test(code)) return 'This sign-in method needs Android verification setup. Please use email sign-in for now.';
  if (/invalid|wrong|user-not-found|credential|expired/i.test(code)) return 'Check your credentials or verification code and try again.';
  if (/email-already/i.test(code)) return 'An account already uses this email.';
  if (/weak-password/i.test(code)) return 'Choose a stronger password.';
  return 'Authentication is unavailable. Check the Firebase configuration and try again.';
}
