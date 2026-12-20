import { createContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Vibration,
  View,
  type GestureResponderEvent,
} from 'react-native';

import { useReducedMotion } from '@/motion';
import type { NemoAvatar } from '@/onboarding/model';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';

const studio = {
  hero: {
    wave: require('../../MASCOT/nemo-studio-wave-mint.png'),
    jar: require('../../MASCOT/nemo-studio-jar-mint.png'),
  },
  success: {
    wave: require('../../MASCOT/nemo-studio-wave-pearl.png'),
    jar: require('../../MASCOT/nemo-studio-jar-pearl.png'),
  },
  thinking: {
    wave: require('../../MASCOT/nemo-studio-wave-midnight.png'),
    jar: require('../../MASCOT/nemo-studio-jar-midnight.png'),
  },
} as const;

type PoseKind = 'wave' | 'jar';

const stateToPose = {
  welcome: 'wave',
  hero: 'wave',
  idle: 'wave',
  helpful: 'wave',
  encouragement: 'wave',
  guidance: 'wave',
  'profile-guidance': 'wave',
  navigator: 'wave',
  savings: 'jar',
  deposit: 'jar',
  growth: 'jar',
  'goal-progress': 'jar',
  happy: 'wave',
  success: 'wave',
  celebration: 'wave',
  'goal-celebration': 'jar',
  'import-success': 'jar',
  thinking: 'wave',
  confused: 'wave',
  question: 'wave',
  sleepy: 'wave',
  waiting: 'wave',
  empty: 'wave',
  offline: 'wave',
  logout: 'wave',
  error: 'wave',
  recovery: 'wave',
  'import-failure': 'wave',
} as const satisfies Record<string, PoseKind>;

export type NemoMascotState = keyof typeof stateToPose;
export type MascotVoiceState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error';
export const MascotArrival = createContext<'completed' | 'logout' | undefined>(undefined);

type Props = {
  from?: NemoMascotState;
  state?: NemoMascotState;
  variant?: NemoAvatar;
  size?: number;
  animated?: boolean;
  rms?: number;
  voiceState?: MascotVoiceState;
  interactive?: boolean;
  showShadow?: boolean;
};

/**
 * 100% GPU-accelerated (`useNativeDriver: true`) 60 FPS Studio 3D Nemo companion rig.
 * Uses the approved Pixar/Blender-grade alpha-matted Nemo renders (Wave & Glass Coin Jar)
 * across 3 studio finishes (Official Mint, Pearl Mint, Midnight), with organic breathing,
 * dynamic floor shadow, audio-reactive voice halo, tap-to-boing, and smooth 3D swipe tilt.
 */
export function NemoMascot({
  state = 'idle',
  variant,
  size = 120,
  animated = true,
  rms = 0,
  voiceState = 'idle',
  interactive,
  showShadow,
}: Props) {
  const reduce = useReducedMotion();
  const { theme } = useTheme();
  const savedAvatar = useOnboardingStore((s) => s.draft.avatar);

  const pose: PoseKind = stateToPose[state];
  const finish: NemoAvatar = variant ?? savedAvatar ?? 'hero';
  const source = studio[finish][pose];

  const canInteract = (interactive ?? size >= 72) && !reduce;
  const renderShadow = showShadow ?? size >= 68;

  const [reveal] = useState(() => new Animated.Value(1));
  const [breathe] = useState(() => new Animated.Value(0));
  const [energy] = useState(() => new Animated.Value(0));
  const [boing] = useState(() => new Animated.Value(0));
  const [tilt] = useState(() => new Animated.Value(0));

  const dragStartX = useRef(0);
  const dragDeltaX = useRef(0);
  const previous = useRef<number>(source);
  const [outgoing, setOutgoing] = useState<number>();

  useLayoutEffect(() => {
    const changed = previous.current !== source;
    const old = previous.current;
    previous.current = source;
    if (!animated || reduce || !changed) {
      reveal.setValue(1);
      const frame = requestAnimationFrame(() => setOutgoing(undefined));
      return () => cancelAnimationFrame(frame);
    }
    const frame = requestAnimationFrame(() => setOutgoing(old));
    reveal.setValue(0);
    const entry = Animated.timing(reveal, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    let mounted = true;
    entry.start(({ finished }) => { if (mounted && finished) setOutgoing(undefined); });
    return () => { mounted = false; cancelAnimationFrame(frame); entry.stop(); };
  }, [source, animated, reduce, reveal]);

  useEffect(() => {
    if (!animated || reduce) {
      breathe.setValue(0);
      return;
    }
    const cycle = voiceState === 'speaking' ? 540 : voiceState === 'processing' ? 840 : 2000;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: cycle, isInteraction: false, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: cycle, isInteraction: false, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => { loop.stop(); breathe.setValue(0); };
  }, [animated, reduce, breathe, voiceState]);

  useEffect(() => {
    if (reduce) { energy.setValue(0); return; }
    const target =
      voiceState === 'listening' ? Math.max(0, Math.min(1, rms))
        : voiceState === 'speaking' ? 0.55
          : voiceState === 'processing' ? 0.35
            : 0;
    const anim = Animated.timing(energy, {
      toValue: target,
      duration: 95,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [rms, voiceState, reduce, energy]);

  function triggerBoing() {
    if (reduce) return;
    if (Platform.OS === 'android') Vibration.vibrate(8);
    boing.setValue(0);
    Animated.sequence([
      Animated.timing(boing, { toValue: 1, duration: 95, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(boing, { toValue: 0, friction: 4, tension: 200, useNativeDriver: true }),
    ]).start();
  }

  function handleGrant(event: GestureResponderEvent) {
    dragStartX.current = event.nativeEvent.pageX;
    dragDeltaX.current = 0;
  }

  function handleMove(event: GestureResponderEvent) {
    const dx = event.nativeEvent.pageX - dragStartX.current;
    dragDeltaX.current = dx;
    tilt.setValue(Math.max(-1, Math.min(1, dx / 90)));
  }

  function handleRelease() {
    const dx = dragDeltaX.current;
    dragDeltaX.current = 0;
    if (Math.abs(dx) < 8) {
      triggerBoing();
      return;
    }
    if (Platform.OS === 'android') Vibration.vibrate(6);
    Animated.spring(tilt, {
      toValue: 0,
      friction: 4.8,
      tension: 130,
      useNativeDriver: true,
    }).start();
  }

  function handleTerminate() {
    dragDeltaX.current = 0;
    Animated.spring(tilt, { toValue: 0, friction: 5, tension: 120, useNativeDriver: true }).start();
  }

  const isError = state === 'error' || state === 'recovery' || state === 'import-failure';
  const hasVoiceHalo = voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'processing';
  const haloColor = voiceState === 'error' ? '#F59E0B' : theme.colors.accent;
  const travel = isError ? 0 : size * (voiceState === 'speaking' ? 0.042 : state === 'thinking' ? 0.032 : 0.026);

  const haloScale = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.10] }),
    energy.interpolate({ inputRange: [0, 1], outputRange: [0, 0.28] }),
  );
  const scaleX = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [1.014, 0.988] }),
    boing.interpolate({ inputRange: [0, 1], outputRange: [0, 0.11] }),
  );
  const scaleY = Animated.add(
    breathe.interpolate({ inputRange: [0, 1], outputRange: [0.988, 1.020] }),
    boing.interpolate({ inputRange: [0, 1], outputRange: [0, -0.11] }),
  );

  const body = (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {hasVoiceHalo && (
        <>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 1.14,
              height: size * 1.14,
              borderRadius: size,
              backgroundColor: haloColor,
              opacity: voiceState === 'listening' ? 0.20 : 0.12,
              transform: [{ scale: haloScale }],
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size * 0.98,
              height: size * 0.98,
              borderRadius: size,
              borderWidth: 1.5,
              borderColor: haloColor,
              opacity: voiceState === 'listening' ? 0.52 : 0.30,
              transform: [{ scale: haloScale }],
            }}
          />
        </>
      )}

      <Animated.View
        style={{
          width: size,
          height: size,
          transform: [
            { perspective: 750 },
            { translateY: breathe.interpolate({ inputRange: [0, 1], outputRange: [0, -travel] }) },
            { rotateY: tilt.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-26deg', '0deg', '26deg'] }) },
            { rotateZ: isError ? '0deg' : Animated.add(
              breathe.interpolate({ inputRange: [0, 1], outputRange: [-1.1, 1.1] }),
              tilt.interpolate({ inputRange: [-1, 0, 1], outputRange: [-6, 0, 6] }),
            ).interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] }) },
            { scaleX: animated && !reduce ? scaleX : 1 },
            { scaleY: animated && !reduce ? scaleY : 1 },
          ],
        }}
      >
        {outgoing !== undefined && (
          <Animated.Image
            source={outgoing}
            resizeMode="contain"
            fadeDuration={0}
            style={{ opacity: Animated.subtract(1, reveal), position: 'absolute', width: size, height: size }}
          />
        )}
        <Animated.Image
          key={String(source)}
          source={source}
          resizeMode="contain"
          fadeDuration={0}
          style={[styles.image, { width: size, height: size, opacity: reveal }]}
        />
      </Animated.View>

      {renderShadow && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: Math.round(size * 0.01),
            width: size * 0.52,
            height: Math.max(6, Math.round(size * 0.075)),
            borderRadius: size,
            backgroundColor: theme.mode === 'dark' ? 'rgba(0,0,0,0.42)' : 'rgba(15,23,42,0.16)',
            opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.42, 0.22] }),
            transform: [{ scaleX: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 0.84] }) }],
          }}
        />
      )}
    </View>
  );

  if (!canInteract) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        {body}
      </View>
    );
  }

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={handleTerminate}
    >
      {body}
    </View>
  );
}

const styles = StyleSheet.create({ image: { resizeMode: 'contain' } });
