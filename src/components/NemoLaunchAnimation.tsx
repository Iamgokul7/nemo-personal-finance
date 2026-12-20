import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { brand } from '@/theme/brand';
import { AppText } from './AppText';
import { NemoMascot } from './NemoMascot';

let launchPlayed = false;
type MotionPreference = 'checking' | 'animated' | 'reduced';

export function useNemoLaunch(storageError: boolean) {
  const [finished, setFinished] = useState(launchPlayed);
  const [preference, setPreference] = useState<MotionPreference>('checking');
  const [values] = useState(() => ({
    opacity: new Animated.Value(0),
    scale: new Animated.Value(0),
    rise: new Animated.Value(0),
    name: new Animated.Value(0),
    subtitle: new Animated.Value(0),
    handoff: new Animated.Value(0),
    exit: new Animated.Value(1),
  }));
  const active = !finished && !storageError;
  const finish = useCallback(() => { launchPlayed = true; setFinished(true); }, []);

  useEffect(() => {
    if (!active) return;
    let mounted = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced) => {
      changed = true;
      if (mounted) setPreference((p) => reduced ? 'reduced' : p === 'checking' ? 'animated' : p);
    });
    const timeout = setTimeout(() => { if (mounted) setPreference((p) => p === 'checking' ? 'animated' : p); }, 180);
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (mounted && !changed) setPreference((p) => p === 'checking' ? (reduced ? 'reduced' : 'animated') : p);
    }).catch(() => { if (mounted) setPreference('animated'); });
    return () => { mounted = false; clearTimeout(timeout); subscription.remove(); };
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const timeout = setTimeout(finish, brand.launch.maxDuration);
    return () => clearTimeout(timeout);
  }, [active, finish]);

  useEffect(() => {
    if (!active || preference === 'checking') return;

    if (preference === 'reduced') {
      const timeout = setTimeout(finish, 1200);
      return () => clearTimeout(timeout);
    }

    const silkyOut = Easing.bezier(0.16, 1, 0.3, 1);
    const silkyInOut = Easing.bezier(0.42, 0, 0.2, 1);

    // ~4.95s seamless choreography driven strictly by completion callback (never cut off halfway!)
    const entrance = Animated.sequence([
      Animated.delay(140),
      Animated.parallel([
        Animated.timing(values.opacity, { toValue: 1, duration: 960, easing: silkyOut, useNativeDriver: true }),
        Animated.timing(values.rise, { toValue: 1, duration: 1120, easing: silkyOut, useNativeDriver: true }),
        Animated.timing(values.scale, { toValue: 1, duration: 1150, easing: silkyOut, useNativeDriver: true }),
        Animated.timing(values.name, { toValue: 1, delay: 540, duration: 760, easing: silkyOut, useNativeDriver: true }),
        Animated.timing(values.subtitle, { toValue: 1, delay: 980, duration: 760, easing: silkyOut, useNativeDriver: true }),
      ]),
      Animated.delay(1700),
      Animated.parallel([
        Animated.timing(values.handoff, { toValue: 1, duration: 950, easing: silkyInOut, useNativeDriver: true }),
        Animated.timing(values.name, { toValue: 0, duration: 540, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(values.subtitle, { toValue: 0, duration: 480, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(values.exit, { toValue: 0, delay: 320, duration: 860, easing: silkyInOut, useNativeDriver: true }),
      ]),
    ]);

    let live = true;
    entrance.start(({ finished: done }) => {
      if (live && done) finish();
    });
    return () => {
      live = false;
      entrance.stop();
    };
  }, [active, preference, values, finish]);

  return { active, preference, values };
}

export function NemoLaunchAnimation({ launch }: { launch: ReturnType<typeof useNemoLaunch> }) {
  const { width, height } = useWindowDimensions();
  const size = Math.max(152, Math.min(216, (width - 64) * 0.56, height * 0.30));
  const still = launch.preference === 'reduced';
  const { values } = launch;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <Animated.View
        style={{
          width: size,
          height: size,
          opacity: still ? 1 : values.opacity,
          transform: [
            {
              translateY: still
                ? 0
                : Animated.add(
                  values.rise.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }),
                  values.handoff.interpolate({ inputRange: [0, 1], outputRange: [0, -108] }),
                ),
            },
            {
              scale: still
                ? 1
                : Animated.multiply(
                  values.scale.interpolate({ inputRange: [0, 1], outputRange: [0.80, 1] }),
                  values.handoff.interpolate({ inputRange: [0, 1], outputRange: [1, 0.80] }),
                ),
            },
          ],
        }}
      >
        <NemoMascot state="welcome" size={size} interactive={false} />
      </Animated.View>

      <Animated.View
        style={[
          styles.nameGroup,
          {
            opacity: still ? 1 : values.name,
            transform: [
              {
                translateY: still
                  ? 0
                  : values.name.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }),
              },
            ],
          },
        ]}
      >
        <AppText variant="title" style={styles.name}>Nemo</AppText>
      </Animated.View>

      <Animated.View
        style={{
          opacity: still ? 1 : values.subtitle,
          transform: [
            {
              translateY: still
                ? 0
                : values.subtitle.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }),
            },
          ],
        }}
      >
        <AppText variant="body" style={styles.subtitle}>
          Your intelligent personal finance companion
        </AppText>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brand.launch.background, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  nameGroup: { marginTop: 18, alignItems: 'center' },
  name: { color: brand.launch.text, fontSize: 44, lineHeight: 50, letterSpacing: -1.2, textAlign: 'center' },
  subtitle: { color: brand.launch.subtitle, fontSize: 14, lineHeight: 20, letterSpacing: 0.2, textAlign: 'center', marginTop: 8, maxWidth: 280 },
});
