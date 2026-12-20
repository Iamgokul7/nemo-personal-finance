import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ease, motion, MotionPressable, useMotionValue, useReducedMotion, MotionReveal, SuccessMark } from '@/motion';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { brand } from '@/theme/brand';

export function HoldConfirm({ label, onConfirm, disabled = false, loading = false, destructive = true }: {
  label: string; onConfirm: () => void; disabled?: boolean; loading?: boolean; destructive?: boolean;
}) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const reduce = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  const animation = useRef<Animated.CompositeAnimation | undefined>(undefined);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  useEffect(() => () => animation.current?.stop(), []);
  function stop() {
    animation.current?.stop();
    progress.setValue(0);
  }
  function confirm() {
    stop();
    setArmed(false);
    if (Platform.OS === 'android' && !reduce) Vibration.vibrate(10);
    onConfirm();
  }
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint="Hold to confirm, or tap twice to confirm."
    accessibilityState={{ disabled: disabled || loading, busy: loading }}
    disabled={disabled || loading} onPressIn={() => {
      if (reduce) return;
      animation.current = Animated.timing(progress, { toValue: 1, duration: 750, easing: Easing.linear, useNativeDriver: true });
      animation.current.start();
    }} onPressOut={stop} delayLongPress={750}
    onLongPress={confirm}
    onPress={() => { if (armed) confirm(); else setArmed(true); }}
    style={{ minHeight: spacing.control + 2, borderRadius: radius.full, borderWidth: 1, borderColor: destructive ? colors.danger : colors.accent,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden', alignSelf: 'center', justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.xl + 4,
      opacity: disabled || loading ? 0.5 : 1 }}>
    <Animated.View pointerEvents="none" style={{ ...StyleSheet.absoluteFill, backgroundColor: destructive ? colors.danger : colors.accent,
      opacity: 0.18, transformOrigin: 'left center', transform: [{ scaleX: progress }] }} />
    <AppText variant="label" tone={destructive ? "danger" : "accent"}>{loading ? 'Working…' : armed ? 'Tap again to confirm' : `Hold to ${label.toLowerCase()}`}</AppText>
  </Pressable>;
}

export function MotionToggle({ label, checked, disabled = false, onChange }: {
  label: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void;
}) {
  const { theme: { colors, spacing } } = useTheme();
  const value = useMotionValue(checked ? 1 : 0);
  const squash = useMotionValue(checked ? 1 : 0, motion.fast);
  return <MotionPressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked, disabled }}
    disabled={disabled} onPress={() => onChange(!checked)}
    style={{ minHeight: spacing.control, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      gap: spacing.md, opacity: disabled ? 0.5 : 1 }}>
    <AppText variant="label" style={{ flexShrink: 1 }}>{label}</AppText>
    <View style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: checked ? colors.accent : colors.surfaceMuted,
      borderWidth: 1, borderColor: checked ? colors.accent : colors.controlBorder, justifyContent: 'center' }}>
      <Animated.View style={{ width: 22, height: 22, borderRadius: 11, marginLeft: 3, backgroundColor: checked ? colors.onAccent : colors.textMuted,
        transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [0, 19] }) },
          { scaleX: squash.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.87, 1] }) }] }} />
    </View>
  </MotionPressable>;
}

export function MotionSheet({ visible, onClose, children, label }: {
  visible: boolean; onClose: () => void; children: ReactNode; label: string;
}) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!visible) { value.setValue(0); return; }
    if (reduce) { value.setValue(1); return; }
    const animation = Animated.spring(value, { toValue: 1, damping: 24, stiffness: 240, mass: 0.8, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [visible, reduce, value]);
  return <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: brand.interaction.backdrop, opacity: value }]} />
      <Pressable accessibilityLabel="Close sheet" accessibilityRole="button" onPress={onClose} style={StyleSheet.absoluteFill} />
      <Animated.View style={{ maxHeight: '85%', backgroundColor: colors.surface, borderTopLeftRadius: radius.card * 2,
        borderTopRightRadius: radius.card * 2, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [360, 0] }) }] }}>
        <SafeAreaView edges={['bottom']} accessibilityLabel={label}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}>{children}</ScrollView>
        </SafeAreaView>
      </Animated.View>
    </View>
  </Modal>;
}

export function ErrorNotice({ children }: { children: string }) {
  const { theme: { colors } } = useTheme();
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    value.setValue(0);
    const animation = Animated.timing(value, { toValue: 1, duration: 280, easing: ease, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [children, reduce, value]);
  return <Animated.View style={{ transform: [{ translateX: value.interpolate({
    inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -4, 4, -3, 2, 0],
  }) }] }}><AppText style={{ color: colors.danger }} accessibilityLiveRegion="polite">{children}</AppText></Animated.View>;
}

export function FeedbackBanner({ message, kind }: { message: string; kind: 'success' | 'error' }) {
  const { theme: { colors, spacing } } = useTheme();
  return <MotionReveal>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm }}>
      {kind === 'success' ? <SuccessMark color={colors.success} /> : null}
      <View style={{ flexShrink: 1 }}>
        {kind === 'error' ? <ErrorNotice>{message}</ErrorNotice>
          : <AppText tone="success" accessibilityLiveRegion="polite">{message}</AppText>}
      </View>
    </View>
  </MotionReveal>;
}

export function TypingDots() {
  const { theme: { colors } } = useTheme();
  const reduce = useReducedMotion();
  const [values] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]);
  useEffect(() => {
    if (reduce) return;
    const animations = values.map((value, index) => Animated.loop(Animated.sequence([
      Animated.delay(index * 110),
      Animated.timing(value, { toValue: 1, duration: 230, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: 230, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.delay((2 - index) * 110 + 360),
    ])));
    animations.forEach(animation => animation.start());
    return () => { animations.forEach(animation => animation.stop()); values.forEach(value => value.setValue(0)); };
  }, [reduce, values]);
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 5 }}>
    {values.map((value, index) => <Animated.View key={index} style={{ width: 7, height: 7, borderRadius: 4,
      backgroundColor: colors.accent, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }] }} />)}
  </View>;
}

export function AttentionNotice({ message }: { message: string }) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    value.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(value, { toValue: 1, duration: 180, easing: ease, useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: 260, easing: ease, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [message, reduce, value]);
  return <Animated.View style={{ transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, 1.015] }) }] }}>
    <AppText variant="caption" tone="warning" accessibilityLiveRegion="polite">{message}</AppText>
  </Animated.View>;
}
