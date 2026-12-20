import { Feather } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MotionPressable, useReducedMotion } from '@/motion';
import type { VoiceState } from '@/services/voice/voiceService';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { NemoMascot } from './NemoMascot';
import { VoiceOrb } from './VoiceOrb';

export function VoiceSessionOverlay({
  visible,
  state,
  rms,
  partialText,
  replyText,
  error,
  autoSpeak,
  onToggleAutoSpeak,
  onOrbPress,
  onClose,
}: {
  visible: boolean;
  state: VoiceState;
  rms: number;
  partialText: string;
  replyText?: string;
  error?: string;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  onOrbPress: () => void;
  onClose: () => void;
}) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const reduce = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) {
      fade.setValue(0);
      return;
    }
    if (reduce) {
      fade.setValue(1);
      return;
    }
    const anim = Animated.timing(fade, { toValue: 1, duration: 240, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [visible, reduce, fade]);

  const statusLabel =
    state === 'listening' ? 'Listening…' :
    state === 'processing' ? 'Thinking…' :
    state === 'speaking' ? 'Speaking · tap orb to interrupt' :
    state === 'error' ? 'Tap the orb to retry' :
    'Tap the orb to speak';

  const mascotState =
    state === 'error' ? 'confused' :
    state === 'processing' ? 'thinking' :
    state === 'speaking' ? 'happy' :
    state === 'listening' ? 'helpful' :
    'welcome';

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[styles.backdrop, { opacity: fade, backgroundColor: colors.background }]}>
        <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
          <View style={[styles.topBar, { paddingHorizontal: spacing.lg }]}>
            <MotionPressable
              accessibilityRole="switch"
              accessibilityLabel="Auto-speak Nemo replies"
              accessibilityState={{ checked: autoSpeak }}
              onPress={onToggleAutoSpeak}
              style={[
                styles.chip,
                {
                  borderRadius: radius.full,
                  borderColor: autoSpeak ? colors.accent : colors.border,
                  backgroundColor: autoSpeak ? colors.surfaceMuted : colors.surface,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <Feather name={autoSpeak ? 'volume-2' : 'volume-x'} size={16} color={autoSpeak ? colors.accent : colors.textMuted} />
              <AppText variant="caption" tone={autoSpeak ? 'accent' : 'muted'}>
                {autoSpeak ? 'Voice on' : 'Muted'}
              </AppText>
            </MotionPressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close voice mode"
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: colors.surfaceMuted, borderRadius: radius.full }]}
            >
              <Feather name="x" size={20} color={colors.text} />
            </Pressable>
          </View>

          <View style={[styles.center, { paddingHorizontal: spacing.xl, gap: spacing.lg }]}>
            <Pressable onPress={onOrbPress} accessibilityRole="button" accessibilityLabel="Tap Nemo to talk or interrupt">
              <NemoMascot
                state={mascotState}
                size={168}
                rms={rms}
                voiceState={state}
                interactive={false}
              />
            </Pressable>
            <AppText variant="label" tone={state === 'error' ? 'warning' : 'accent'} accessibilityLiveRegion="polite">
              {statusLabel}
            </AppText>
            <VoiceOrb state={state} rms={rms} size={86} onPress={onOrbPress} />
            <View style={styles.captionBox}>
              {error ? (
                <AppText tone="warning" style={styles.centerText} accessibilityLiveRegion="polite">
                  {error}
                </AppText>
              ) : partialText ? (
                <AppText variant="heading" style={styles.centerText} accessibilityLiveRegion="polite">
                  “{partialText}”
                </AppText>
              ) : replyText ? (
                <AppText tone="muted" style={styles.centerText} numberOfLines={4}>
                  {replyText}
                </AppText>
              ) : (
                <AppText tone="muted" style={styles.centerText}>
                  Ask about your balance, spending, budget, or savings goals.
                </AppText>
              )}
            </View>
          </View>

          <View style={[styles.bottomBar, { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg }]}>
            <MotionPressable
              accessibilityRole="button"
              accessibilityLabel="Switch to typing"
              onPress={onClose}
              style={[
                styles.textSwitch,
                {
                  borderRadius: radius.full,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                  paddingHorizontal: spacing.xl,
                },
              ]}
            >
              <Feather name="type" size={16} color={colors.text} />
              <AppText variant="label">Switch to text</AppText>
            </MotionPressable>
          </View>
        </SafeAreaView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  container: { flex: 1, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 56 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, borderWidth: 1 },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  captionBox: { minHeight: 72, justifyContent: 'center', alignItems: 'center', maxWidth: 340 },
  centerText: { textAlign: 'center' },
  bottomBar: { alignItems: 'center' },
  textSwitch: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1 },
});
