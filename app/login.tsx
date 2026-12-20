import { Feather, FontAwesome } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useContext, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { AppButton, AppInput, AppText, BackArrowButton, Divider, Screen, SectionHeader } from '@/components';
import { MotionSheet } from '@/components/InteractionFeedback';
import { MascotArrival, NemoMascot } from '@/components/NemoMascot';
import { MotionPressable, MotionReveal, useMotionValue } from '@/motion';
import {
  authError, emailLogin, firebaseEnabled, firebaseLogout, googleLogin, isAuthCancelled, localDevelopmentAuth,
  phoneLogin, refreshIdentity, resetPassword, sendVerification, type PhoneChallenge,
} from '@/services/auth/firebaseAuth';
import { useLocalSession } from '@/store/localSessionStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';

type Mode = 'login' | 'signup' | 'phone' | 'reset';

const COUNTRY_CODES = [
  { flag: '🇮🇳', name: 'India', dial: '+91' },
  { flag: '🇺🇸', name: 'United States', dial: '+1' },
  { flag: '🇬🇧', name: 'United Kingdom', dial: '+44' },
  { flag: '🇦🇪', name: 'UAE', dial: '+971' },
  { flag: '🇸🇬', name: 'Singapore', dial: '+65' },
  { flag: '🇨🇦', name: 'Canada', dial: '+1' },
  { flag: '🇦🇺', name: 'Australia', dial: '+61' },
  { flag: '🇩🇪', name: 'Germany', dial: '+49' },
  { flag: '🇫🇷', name: 'France', dial: '+33' },
  { flag: '🇯🇵', name: 'Japan', dial: '+81' },
] as const;

export default function Login() {
  const router = useRouter();
  const arrival = useContext(MascotArrival);
  const { theme: { colors, radius, spacing } } = useTheme();
  const completed = useOnboardingStore((s) => s.onboardingCompleted);
  const draft = useOnboardingStore((s) => s.draft);
  const { setSignedIn, error: sessionError, retry, needsVerification } = useLocalSession();

  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [country, setCountry] = useState<(typeof COUNTRY_CODES)[number]>(COUNTRY_CODES[0]);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [phoneLocal, setPhoneLocal] = useState('');
  const [code, setCode] = useState('');
  const [challenge, setChallenge] = useState<PhoneChallenge>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!resendAt) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [resendAt]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage(''); setNotice('');
    try { await action(); }
    catch (e) {
      if (!isAuthCancelled(e)) setMessage(authError(e));
    }
    finally { setBusy(false); }
  }

  function switchMode(next: Mode) {
    setMode(next); setMessage(''); setNotice(''); setPassword(''); setConfirmation('');
    setChallenge(undefined); setCode(''); setShowPassword(false); setResendAt(0); setSeconds(0);
  }

  function fullPhone(): string {
    const digits = phoneLocal.replace(/\D/g, '');
    return `${country.dial}${digits}`;
  }

  async function submit() {
    if (localDevelopmentAuth) {
      if (completed && email.trim().toLowerCase() !== draft.email.trim().toLowerCase()) {
        setMessage('Enter the email of the local profile.'); return;
      }
      await run(async () => {
        if (await setSignedIn(true)) router.replace(completed ? '/home' : '/onboarding/welcome');
      });
      return;
    }
    if (mode === 'phone') {
      const e164 = fullPhone();
      if (!/^\+[1-9]\d{7,14}$/.test(e164)) {
        setMessage('Enter a valid mobile number.'); return;
      }
      if (challenge && !/^\d{6}$/.test(code)) {
        setMessage('Enter the six-digit SMS code.'); return;
      }
      await run(async () => {
        if (challenge) { await challenge.confirm(code); setPassword(''); }
        else { setChallenge(await phoneLogin(e164)); setResendAt(Date.now() + 30000); }
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setMessage('Enter a valid email address.'); return;
    }
    if (mode !== 'reset' && password.length < 6) {
      setMessage('Enter a password of at least six characters.'); return;
    }
    if (mode === 'signup' && password !== confirmation) {
      setMessage('Passwords must match.'); return;
    }
    await run(async () => {
      if (mode === 'reset') {
        await resetPassword(email.trim());
        setNotice('If an account exists, a reset email has been sent.');
      } else {
        await emailLogin(email.trim(), password, mode === 'signup');
        setPassword('');
      }
    });
  }

  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  const isStrongSignup = mode === 'signup' && password.length >= 12 && classes >= 3;

  const greetingLine =
    message ? message :
    busy ? 'Checking you in…' :
    isStrongSignup ? 'Strong password!' :
    mode === 'signup' ? 'Let’s create your space' :
    mode === 'phone' ? 'Quick SMS verification' :
    mode === 'reset' ? 'We’ll email a reset link' :
    'Your personal money companion';

  return (
    <Screen scroll keyboardAvoiding contentStyle={styles.screen}>
      {mode !== 'login' && (
        <View style={styles.topRow}>
          <BackArrowButton accessibilityLabel="Back to sign in" onPress={() => switchMode('login')} />
        </View>
      )}

      <View style={styles.center}>
        <NemoMascot
          state={message ? 'recovery' : busy ? 'thinking' : isStrongSignup ? 'happy' : arrival === 'logout' ? 'logout' : 'welcome'}
          size={136}
        />
        <View style={[styles.speechPill, { backgroundColor: colors.surfaceMuted, borderColor: message ? colors.warning : colors.border, borderRadius: radius.full }]}>
          <AppText variant="caption" tone={message ? 'warning' : isStrongSignup ? 'accent' : 'muted'} style={styles.centerText} accessibilityLiveRegion="polite">
            {greetingLine}
          </AppText>
        </View>
      </View>

      <View style={styles.titleWrap}>
        <SectionHeader
          title={mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Reset password' : mode === 'phone' ? 'Phone sign-in' : 'Welcome to Nemo'}
        />
      </View>

      {localDevelopmentAuth ? (
        <View style={{ gap: spacing.md }}>
          <AppText tone="warning" style={styles.centerText}>Development fallback. Local access does not verify identity.</AppText>
          {completed && <AppInput label="Profile email" value={email} onChangeText={setEmail} autoCapitalize="none" inputMode="email" />}
          <AppButton label={completed ? 'Open local profile' : 'Continue locally'} loading={busy} onPress={() => { void submit(); }} />
        </View>
      ) : firebaseEnabled ? (
        <View style={{ gap: spacing.md }}>
          {mode === 'phone' ? (
            <View style={{ gap: spacing.sm }}>
              <View style={styles.phoneRow}>
                <MotionPressable
                  accessibilityRole="button"
                  accessibilityLabel={`Country code ${country.name} ${country.dial}`}
                  disabled={Boolean(challenge)}
                  onPress={() => setCountryPickerOpen(true)}
                  style={[styles.countryBtn, {
                    borderRadius: radius.control,
                    borderColor: colors.controlBorder,
                    backgroundColor: colors.surface,
                    opacity: challenge ? 0.55 : 1,
                  }]}
                >
                  <AppText variant="label">{country.flag} {country.dial}</AppText>
                  <Feather name="chevron-down" size={14} color={colors.textMuted} />
                </MotionPressable>
                <View style={{ flex: 1 }}>
                  <AppInput
                    label="Mobile number"
                    value={phoneLocal}
                    onChangeText={setPhoneLocal}
                    inputMode="tel"
                    editable={!challenge}
                    maxLength={15}
                  />
                </View>
              </View>
              {challenge && (
                <>
                  <AppInput label="SMS verification code" value={code} onChangeText={setCode} inputMode="numeric" maxLength={6} />
                  <OtpDigits code={code} />
                </>
              )}
            </View>
          ) : (
            <>
              <AppInput label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" inputMode="email" />
              {mode !== 'reset' && (
                <>
                  <AppInput
                    label="Password"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    trailing={<PasswordVisibility visible={showPassword} onPress={() => setShowPassword(!showPassword)} />}
                  />
                  {mode === 'signup' && !!password && (
                    <MotionReveal>
                      <PasswordStrength password={password} />
                    </MotionReveal>
                  )}
                  {mode === 'signup' && (
                    <AppInput
                      label="Confirm password"
                      value={confirmation}
                      onChangeText={setConfirmation}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                    />
                  )}
                </>
              )}
            </>
          )}

          <AppButton
            label={
              mode === 'phone' ? (challenge ? 'Verify code' : 'Send SMS code') :
              mode === 'reset' ? 'Send reset email' :
              mode === 'signup' ? 'Create your account' :
              'Sign in'
            }
            loading={busy}
            success={Boolean(notice)}
            onPress={() => { void submit(); }}
          />

          {mode === 'phone' && challenge && (
            <AppButton
              label={seconds ? `Resend in ${seconds}s` : 'Resend code'}
              variant="text"
              compact
              disabled={busy || seconds > 0}
              onPress={() => {
                void run(async () => {
                  setChallenge(await phoneLogin(fullPhone()));
                  setCode('');
                  setResendAt(Date.now() + 30000);
                  setNotice('A new code was requested.');
                });
              }}
            />
          )}

          {mode === 'login' && (
            <>
              <View style={styles.providerRow}>
                <AppButton
                  label="Google"
                  accessibilityLabel="Continue with Google"
                  leading={<FontAwesome name="google" size={17} color="#4285F4" />}
                  style={{ flex: 1 }}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => { void run(googleLogin); }}
                />
                <AppButton
                  label="Phone"
                  accessibilityLabel="Sign in with phone"
                  leading={<PhoneIcon />}
                  style={{ flex: 1 }}
                  variant="secondary"
                  disabled={busy}
                  onPress={() => switchMode('phone')}
                />
              </View>
              <View style={styles.linksRow}>
                <AppButton label="Create account" variant="text" compact onPress={() => switchMode('signup')} />
                <AppButton label="Forgot password" variant="text" compact onPress={() => switchMode('reset')} />
              </View>
            </>
          )}
        </View>
      ) : (
        <AppText tone="warning" style={styles.centerText}>Firebase configuration is required for this build.</AppText>
      )}

      {!!notice && <AppText accessibilityLiveRegion="polite" style={styles.centerText}>{notice}</AppText>}

      {sessionError && (
        <View style={{ gap: spacing.sm, alignItems: 'center' }}>
          <AppText tone="danger" style={styles.centerText}>{sessionError}</AppText>
          {needsVerification && (
            <>
              <AppButton
                label="Send verification email"
                variant="secondary"
                compact
                loading={busy}
                onPress={() => {
                  void run(async () => {
                    await sendVerification();
                    setNotice('Verification email sent. Open the link, then return here.');
                  });
                }}
              />
              <AppButton
                label="I have verified my email"
                compact
                loading={busy}
                onPress={() => {
                  void run(async () => {
                    await refreshIdentity();
                    await retry(completed, draft.email);
                  });
                }}
              />
            </>
          )}
          <AppButton label="Retry session" variant="text" compact onPress={() => { void retry(completed, draft.email); }} />
          {firebaseEnabled && (
            <AppButton label="Sign out of Firebase" variant="text" compact onPress={() => { void run(firebaseLogout); }} />
          )}
        </View>
      )}

      {/* Country Code Picker Sheet */}
      <MotionSheet visible={countryPickerOpen} onClose={() => setCountryPickerOpen(false)} label="Choose country code">
        <AppText variant="heading" style={styles.centerText}>Country code</AppText>
        {COUNTRY_CODES.map((item, idx) => (
          <View key={`${item.name}-${item.dial}`}>
            {idx > 0 && <Divider />}
            <Pressable
              accessibilityRole="button"
              onPress={() => { setCountry(item); setCountryPickerOpen(false); }}
              style={styles.countryRow}
            >
              <AppText variant="label">{item.flag}  {item.name}</AppText>
              <AppText variant="label" tone={country.name === item.name ? 'accent' : 'muted'}>{item.dial}</AppText>
            </Pressable>
          </View>
        ))}
      </MotionSheet>
    </Screen>
  );
}

function PasswordVisibility({ visible, onPress }: { visible: boolean; onPress: () => void }) {
  const { theme: { colors } } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={visible ? 'Hide password' : 'Show password'}
      onPress={onPress}
      style={{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }}
    >
      <Feather name={visible ? 'eye-off' : 'eye'} size={19} color={colors.textMuted} />
    </Pressable>
  );
}

function PhoneIcon() {
  const { theme: { colors } } = useTheme();
  return <Feather name="phone" size={17} color={colors.text} />;
}

function PasswordStrength({ password }: { password: string }) {
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length;
  const strength = password.length >= 12 && classes >= 3 ? 2 : password.length >= 8 && classes >= 2 ? 1 : 0;
  const scale = useMotionValue(strength / 2);
  const color = ['#F87171', '#FBBF24', '#14B8A6'][strength];
  return (
    <View style={styles.strengthRow}>
      <Animated.View style={{ transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.08] }) }] }}>
        <Feather name={strength === 2 ? 'smile' : strength === 1 ? 'meh' : 'frown'} size={19} color={color} />
      </Animated.View>
      <AppText variant="caption" style={{ color }}>
        {['Weak password', 'Moderate password', 'Strong password'][strength]}
      </AppText>
    </View>
  );
}

function OtpDigits({ code }: { code: string }) {
  const { theme: { colors, spacing } } = useTheme();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: spacing.sm }}>
      {Array.from({ length: 6 }, (_, index) => (
        <OtpDigit key={index} digit={code[index] ?? ''} color={colors.controlBorder} />
      ))}
    </View>
  );
}

function OtpDigit({ digit, color }: { digit: string; color: string }) {
  const scale = useMotionValue(digit ? 1 : 0);
  return (
    <Animated.View style={{
      flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
      borderWidth: 1, borderColor: color, borderRadius: 12,
      transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
    }}>
      <AppText variant="heading">{digit || '–'}</AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { justifyContent: 'center', gap: 14, alignSelf: 'center', width: '100%', maxWidth: 460 },
  topRow: { alignSelf: 'flex-start' },
  center: { alignItems: 'center', gap: 12 },
  speechPill: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 6 },
  titleWrap: { alignItems: 'center' },
  centerText: { textAlign: 'center' },
  phoneRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  countryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48,
    paddingHorizontal: 12, borderWidth: 1, marginBottom: 0,
  },
  countryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  providerRow: { flexDirection: 'row', gap: 10 },
  linksRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  strengthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
