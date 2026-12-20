import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Vibration, View } from 'react-native';

import { parseNonNegativeAmountCents } from '@/finance/money';
import { MotionPressable, useReducedMotion } from '@/motion';
import type { Currency } from '@/onboarding/model';
import { useTheme } from '@/theme';
import { formatCurrency } from '@/utils/currency';
import { AppText } from './AppText';

const PRESETS_INR = [
  { label: '₹2K', cents: 200000 },
  { label: '₹5K', cents: 500000 },
  { label: '₹10K', cents: 1000000 },
  { label: '₹25K', cents: 2500000 },
  { label: '₹50K', cents: 5000000 },
  { label: '₹1L', cents: 10000000 },
] as const;

const PRESETS_DEFAULT = [
  { label: '200', cents: 20000 },
  { label: '500', cents: 50000 },
  { label: '1K', cents: 100000 },
  { label: '2.5K', cents: 250000 },
  { label: '5K', cents: 500000 },
  { label: '10K', cents: 1000000 },
] as const;

/**
 * 100% GPU-driven (`useNativeDriver: true`) allocation slider with connected Quick Amount pills.
 * Uses pure `translateX` + `scale` on thumb and `scaleX` on track (zero mixed JS/native drivers).
 */
export function BudgetAmountSlider({
  value,
  initialCents,
  currency,
  onChange,
  disabled,
}: {
  value: string;
  initialCents: number;
  currency: Currency;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const reduce = useReducedMotion();
  const presets = currency === 'INR' ? PRESETS_INR : PRESETS_DEFAULT;
  const [width, setWidth] = useState(240);
  const [dragging, setDragging] = useState(false);
  const cents = parseNonNegativeAmountCents(value) ?? 0;

  const range = useMemo(() => {
    const base = currency === 'INR' ? 5000000 : 500000;
    const peak = Math.max(cents, initialCents);
    if (peak <= base) return base;
    const tiers = currency === 'INR'
      ? [10000000, 25000000, 50000000, 100000000, 1000000000]
      : [1000000, 2500000, 5000000, 10000000, 100000000];
    return tiers.find((t) => t >= peak * 1.2) ?? Math.max(peak, tiers[tiers.length - 1]);
  }, [cents, initialCents, currency]);

  const step = Math.max(100, Math.round(range / 100 / 100) * 100);
  const fraction = Math.max(0, Math.min(1, range > 0 ? cents / range : 0));

  const [thumbAnim] = useState(() => new Animated.Value(fraction));
  const [thumbScale] = useState(() => new Animated.Value(1));
  const isDraggingRef = useRef(false);
  const startRef = useRef({ pageX: 0, x: 0 });
  const lastCentsRef = useRef(cents);

  useEffect(() => {
    lastCentsRef.current = cents;
  }, [cents]);

  useEffect(() => {
    if (isDraggingRef.current) return;
    if (reduce) {
      thumbAnim.setValue(fraction);
      return;
    }
    const anim = Animated.spring(thumbAnim, {
      toValue: fraction,
      damping: 22,
      stiffness: 240,
      mass: 0.7,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [fraction, reduce, thumbAnim]);

  useEffect(() => {
    if (reduce) return;
    const anim = Animated.spring(thumbScale, {
      toValue: dragging ? 1.22 : 1,
      damping: 18,
      stiffness: 260,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [dragging, reduce, thumbScale]);

  function updateFromX(x: number) {
    const ratio = Math.max(0, Math.min(1, x / Math.max(1, width)));
    const snapped = Math.round((ratio * range) / step) * step;
    const next = Math.max(0, Math.min(range, snapped));
    thumbAnim.setValue(range > 0 ? next / range : 0);
    if (next !== lastCentsRef.current) {
      lastCentsRef.current = next;
      onChange((next / 100).toFixed(2));
    }
  }

  function applyPreset(presetCents: number) {
    if (disabled) return;
    if (Platform.OS === 'android' && !reduce) Vibration.vibrate(6);
    lastCentsRef.current = presetCents;
    onChange((presetCents / 100).toFixed(2));
  }

  const thumbMaxX = Math.max(1, width - 28);

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.headerRow}>
        <AppText variant="label">Quick amount</AppText>
        <AppText variant="label" tone="accent" style={styles.tabNums}>
          {formatCurrency(cents / 100, currency)}
        </AppText>
      </View>

      <View style={styles.scaleRow}>
        {presets.map((p) => {
          const active = cents === p.cents;
          return (
            <MotionPressable
              key={p.label}
              accessibilityRole="button"
              accessibilityLabel={`Set monthly budget to ${p.label}`}
              accessibilityState={{ selected: active }}
              disabled={disabled}
              onPress={() => applyPreset(p.cents)}
              style={{
                paddingHorizontal: 12,
                minHeight: 34,
                borderRadius: radius.full,
                borderWidth: 1,
                borderColor: active ? colors.accent : colors.border,
                backgroundColor: active ? colors.accent : colors.surfaceMuted,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <AppText variant="caption" tone={active ? 'onAccent' : 'default'} style={styles.tabNums}>
                {p.label}
              </AppText>
            </MotionPressable>
          );
        })}
      </View>

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Monthly allocation slider"
        accessibilityState={{ disabled }}
        accessibilityValue={{ min: 0, max: range, now: Math.min(range, cents), text: formatCurrency(cents / 100, currency) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (disabled) return;
          const next = Math.max(0, Math.min(range, cents + (event.nativeEvent.actionName === 'increment' ? step : -step)));
          lastCentsRef.current = next;
          onChange((next / 100).toFixed(2));
        }}
        onLayout={(event) => setWidth(Math.max(40, event.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => !disabled}
        onStartShouldSetResponderCapture={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onMoveShouldSetResponderCapture={() => !disabled}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          isDraggingRef.current = true;
          setDragging(true);
          startRef.current = { pageX: event.nativeEvent.pageX, x: event.nativeEvent.locationX };
          updateFromX(startRef.current.x);
        }}
        onResponderMove={(event) => {
          const x = startRef.current.x + (event.nativeEvent.pageX - startRef.current.pageX);
          updateFromX(x);
        }}
        onResponderRelease={() => {
          isDraggingRef.current = false;
          setDragging(false);
        }}
        onResponderTerminate={() => {
          isDraggingRef.current = false;
          setDragging(false);
        }}
        style={{ height: 50, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceMuted, overflow: 'hidden' }}>
          <Animated.View
            style={{
              width: '100%',
              height: 8,
              borderRadius: 4,
              backgroundColor: colors.accent,
              transformOrigin: 'left center',
              transform: [{ scaleX: thumbAnim }],
            }}
          />
        </View>
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: colors.accent,
            borderWidth: 3,
            borderColor: colors.surface,
            transform: [
              { translateX: thumbAnim.interpolate({ inputRange: [0, 1], outputRange: [0, thumbMaxX] }) },
              { scale: thumbScale },
            ],
          }}
        />
      </View>

      <View style={styles.rangeLabels}>
        <AppText variant="caption" tone="muted" style={styles.tabNums}>0</AppText>
        <AppText variant="caption" tone="muted" style={styles.tabNums}>{formatCurrency(range / 100, currency)}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scaleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  rangeLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  tabNums: { fontVariant: ['tabular-nums'] },
});
