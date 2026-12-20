import { Feather } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { MotionPressable, useReducedMotion } from '@/motion';
import type { VoiceState } from '@/services/voice/voiceService';
import { useTheme } from '@/theme';

/**
 * Compact Codex/Gemini-style glowing voice dot button for chat composer & onboarding.
 */
export function VoiceDotButton({
  active = false,
  disabled = false,
  onPress,
  size = 44,
  accessibilityLabel = 'Start voice conversation with Nemo',
}: {
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
  size?: number;
  accessibilityLabel?: string;
}) {
  const { theme: { colors } } = useTheme();
  const reduce = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active || reduce) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(0);
    };
  }, [active, reduce, pulse]);

  const core = Math.round(size * 0.78);
  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      containerStyle={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        justifyContent: 'center',
        alignItems: 'center',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: size / 2,
            backgroundColor: colors.accent,
            opacity: active
              ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.38] })
              : 0.14,
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.24] }) }],
          },
        ]}
      />
      <View
        style={{
          width: core,
          height: core,
          borderRadius: core / 2,
          backgroundColor: active ? colors.accent : colors.surfaceMuted,
          borderWidth: 1.5,
          borderColor: colors.accent,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Feather name={active ? 'radio' : 'mic'} size={16} color={active ? colors.onAccent : colors.accent} />
      </View>
    </MotionPressable>
  );
}

/**
 * Audio-reactive multi-layered glowing orb inspired by Gemini Live / ChatGPT Voice.
 */
export function VoiceOrb({
  state,
  rms,
  size = 132,
  onPress,
}: {
  state: VoiceState;
  rms: number;
  size?: number;
  onPress?: () => void;
}) {
  const { theme: { colors } } = useTheme();
  const reduce = useReducedMotion();
  const [energy] = useState(() => new Animated.Value(0));
  const [breath] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduce) {
      energy.setValue(0);
      return;
    }
    const target = state === 'listening' ? rms : state === 'speaking' ? 0.45 : state === 'processing' ? 0.28 : 0;
    const anim = Animated.timing(energy, {
      toValue: target,
      duration: 90,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [rms, state, reduce, energy]);

  useEffect(() => {
    if (reduce || state === 'idle' || state === 'error') {
      breath.setValue(0);
      return;
    }
    const duration = state === 'processing' ? 650 : state === 'speaking' ? 520 : 1200;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      breath.setValue(0);
    };
  }, [state, reduce, breath]);

  const outerColor = state === 'error' ? colors.warning : colors.accent;
  const ringScale = Animated.add(
    breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }),
    energy.interpolate({ inputRange: [0, 1], outputRange: [0, 0.34] }),
  );
  const coreScale = Animated.add(
    breath.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.04] }),
    energy.interpolate({ inputRange: [0, 1], outputRange: [0, 0.16] }),
  );

  const iconName: React.ComponentProps<typeof Feather>['name'] =
    state === 'listening' ? 'mic' :
    state === 'speaking' ? 'volume-2' :
    state === 'processing' ? 'loader' :
    state === 'error' ? 'mic-off' :
    'mic';

  return (
    <MotionPressable
      accessibilityRole="button"
      accessibilityLabel={
        state === 'listening' ? 'Stop listening' :
        state === 'speaking' ? 'Interrupt Nemo and speak' :
        'Tap to talk to Nemo'
      }
      onPress={onPress}
      style={{ width: size * 1.4, height: size * 1.4, alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size * 1.18,
          height: size * 1.18,
          borderRadius: size,
          backgroundColor: outerColor,
          opacity: state === 'idle' ? 0.1 : 0.22,
          transform: [{ scale: ringScale }],
        }}
      />
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: size * 0.94,
          height: size * 0.94,
          borderRadius: size,
          borderWidth: 1.5,
          borderColor: outerColor,
          opacity: state === 'idle' ? 0.3 : 0.55,
          transform: [{ scale: ringScale }],
        }}
      />
      <Animated.View
        style={{
          width: size * 0.68,
          height: size * 0.68,
          borderRadius: size,
          backgroundColor: outerColor,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: coreScale }],
        }}
      >
        <Feather name={iconName} size={28} color={colors.onAccent} />
      </Animated.View>
    </MotionPressable>
  );
}
