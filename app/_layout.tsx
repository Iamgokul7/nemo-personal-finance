import { useLocalSession } from '@/store/localSessionStore';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';

import { AppButton, AppText, Screen } from '@/components';
import { NemoLaunchAnimation, useNemoLaunch } from '@/components/NemoLaunchAnimation';
import { MascotArrival } from '@/components/NemoMascot';
import { useCloudSyncStore } from '@/services/sync/cloudSync';
import { useOnboardingStore } from '@/store/onboardingStore';
import { ThemeProvider, useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { useReducedMotion } from '@/motion';

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ThemedStack />
    </ThemeProvider>
  );
}

function ThemedStack() {
  const router = useRouter();
  const segments = useSegments();
  const { theme, setMode } = useTheme();
  const reducedMotion = useReducedMotion();
  const preference = useOnboardingStore((state) => state.draft.theme);
  const hydrateForUser = useOnboardingStore((state) => state.hydrateForUser);
  const ready = useOnboardingStore((state) => state.ready);
  const completed = useOnboardingStore((state) => state.onboardingCompleted);
  const error = useOnboardingStore((state) => state.storageError);
  const session = useLocalSession();
  const previous = useRef<{ signedIn: boolean; completed: boolean } | undefined>(undefined);
  const [arrival, setArrival] = useState<'completed' | 'logout'>();

  const hydrateSession = session.hydrate;
  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  useEffect(() => {
    if (!session.ready) return;
    const uid = session.signedIn ? session.identity?.uid : undefined;
    let active = true;
    void (async () => {
      await hydrateForUser(uid);
      if (uid && active) {
        const restored = await useCloudSyncStore.getState().pullWorkspace(uid);
        if (restored && active) {
          await useOnboardingStore.getState().hydrate();
        }
      }
    })();
    return () => { active = false; };
  }, [session.ready, session.signedIn, session.identity?.uid, hydrateForUser]);

  useEffect(() => {
    if (!ready || !session.ready) return;
    const last = previous.current;
    previous.current = { signedIn: session.signedIn, completed };
    const event = last?.signedIn && !session.signedIn ? 'logout'
      : last?.signedIn && !last.completed && completed ? 'completed' : undefined;
    setArrival(event);
    if (!event) return;
    const timer = setTimeout(() => setArrival(undefined), 1600);
    return () => clearTimeout(timer);
  }, [ready, session.ready, session.signedIn, completed]);

  // Explicit route sync prevents blank frames when <Stack.Protected> flips after login/signup/logout.
  useEffect(() => {
    if (!ready || !session.ready) return;
    const top = segments[0];
    if (!session.signedIn && top !== 'login') {
      router.replace('/login');
    } else if (session.signedIn && !completed && top !== 'onboarding') {
      router.replace('/onboarding/welcome');
    } else if (session.signedIn && completed && top !== '(main)') {
      router.replace('/home');
    }
  }, [ready, session.ready, session.signedIn, completed, segments, router]);

  const launch = useNemoLaunch(Boolean(error));
  useEffect(() => { setMode(preference); }, [preference, setMode]);

  return (
    <View style={[styles.fill, launch.active && styles.launchBackground]}>
      <StatusBar style={launch.active || theme.mode === 'dark' ? 'light' : 'dark'} />
      <View
        style={styles.fill}
        pointerEvents={launch.active ? 'none' : 'auto'}
        accessibilityElementsHidden={launch.active}
        importantForAccessibility={launch.active ? 'no-hide-descendants' : 'auto'}
      >
        <MascotArrival.Provider value={arrival}>
          <Stack
            screenOptions={{
              headerShown: false,
              animation: reducedMotion ? 'none' : 'fade',
              animationDuration: 320,
              contentStyle: { backgroundColor: theme.colors.background },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Protected guard={ready && session.ready && session.signedIn && !completed}>
              <Stack.Screen name="onboarding" />
            </Stack.Protected>
            <Stack.Protected guard={ready && session.ready && session.signedIn && completed}>
              <Stack.Screen name="(main)" />
            </Stack.Protected>
            <Stack.Protected guard={ready && session.ready && !session.signedIn}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
        </MascotArrival.Provider>
        {(!ready || !session.ready) && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.background }]}>
            <Screen contentStyle={{ gap: theme.spacing.md, justifyContent: 'center', alignItems: 'center' }}>
              {!error && <ActivityIndicator size="large" color={theme.colors.accent} />}
              <AppText accessibilityLiveRegion="polite">{error ?? 'Opening Nemo…'}</AppText>
              {error && <AppButton label="Try again" onPress={() => { void hydrateForUser(session.identity?.uid); }} />}
            </Screen>
          </View>
        )}
      </View>
      {launch.active && (
        <Animated.View accessibilityViewIsModal style={[styles.launch, { opacity: launch.values.exit }]}>
          <NemoLaunchAnimation launch={launch} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  launchBackground: { backgroundColor: brand.launch.background },
  launch: { ...StyleSheet.absoluteFill, zIndex: 1, backgroundColor: brand.launch.background, justifyContent: 'center' },
});
