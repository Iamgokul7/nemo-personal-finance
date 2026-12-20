import { Feather } from '@expo/vector-icons';
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import {
  AccessibilityInfo, Animated, Easing, PanResponder, Pressable, StyleSheet, View,
  type PressableProps, type StyleProp, type ViewStyle,
} from 'react-native';
import { brand } from '@/theme/brand';

export const motion = { fast: 160, normal: 260, reveal: 360, stagger: 45 } as const;
export const ease = Easing.inOut(Easing.cubic);
let reduced = false;
const listeners = new Set<() => void>();
let subscription: ReturnType<typeof AccessibilityInfo.addEventListener> | undefined;
let generation = 0;
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    const current = ++generation;
    const update = (value: boolean) => {
      if (current !== generation || reduced === value) return;
      reduced = value;
      listeners.forEach(notify => notify());
    };
    subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => {});
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      generation++;
      subscription?.remove();
      subscription = undefined;
      reduced = false;
    }
  };
}
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => reduced, () => true);
}

export function useMotionValue(target: number, duration: number = motion.normal) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(target));
  useEffect(() => {
    if (reduce) { value.setValue(target); return; }
    const animation = Animated.timing(value, {
      toValue: target, duration, easing: ease, useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [target, duration, reduce, value]);
  return value;
}

export function useShake(message?: string) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!message || reduce) { value.setValue(1); return; }
    value.setValue(0);
    const animation = Animated.timing(value, { toValue: 1, duration: 280, easing: Easing.linear, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [message, reduce, value]);
  return value.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -4, 4, -3, 2, 0] });
}

export function useEntrance(delay = 0) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) { value.setValue(1); return; }
    value.setValue(0);
    const animation = Animated.timing(value, { toValue: 1, delay, duration: motion.reveal,
      easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [delay, reduce, value]);
  return { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [7, 0] }) }] };
}

export function MotionReveal({ children, delay = 0, origin = false, spring = false, style, replayKey }: {
  children: ReactNode; delay?: number; origin?: boolean; spring?: boolean; style?: StyleProp<ViewStyle>; replayKey?: string | number;
}) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    value.setValue(reduce ? 1 : 0);
    if (reduce) return;
    const animation = spring ? Animated.sequence([
      Animated.delay(delay),
      Animated.spring(value, { toValue: 1, damping: 26, stiffness: 240, mass: 0.8, useNativeDriver: true }),
    ]) : Animated.timing(value, {
      toValue: 1, delay, duration: motion.reveal, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [value, reduce, delay, replayKey, spring]);
  return <Animated.View style={[style, {
    opacity: value,
    ...(origin ? { transformOrigin: 'top left' } : {}),
    transform: [
      { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [origin ? -4 : 8, 0] }) },
      { scale: value.interpolate({ inputRange: [0, 1], outputRange: [origin ? 0.94 : 0.98, 1] }) },
    ],
  }]}>{children}</Animated.View>;
}

export function Expandable({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [height] = useState(() => new Animated.Value(0));
  const [measured, setMeasured] = useState(0);
  useEffect(() => {
    const target = expanded ? measured : 0;
    if (reduce) { height.setValue(target); return; }
    const animation = Animated.timing(height, { toValue: target, duration: motion.normal, easing: ease, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [expanded, measured, reduce, height]);
  return <Animated.View pointerEvents={expanded ? 'auto' : 'none'} accessibilityElementsHidden={!expanded} importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
    style={{ height, overflow: 'hidden' }}>
    <View onLayout={event => setMeasured(event.nativeEvent.layout.height)}
      style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>{children}</View>
  </Animated.View>;
}

export function MotionPressable({ onPressIn, onPressOut, children, containerStyle, highlightColor, ...props }: Omit<PressableProps, 'children'> & {
  children?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  highlightColor?: string;
}) {
  const [pressed, setPressed] = useState(false);
  const value = useMotionValue(pressed && !props.disabled ? 1 : 0, motion.fast);
  return <Animated.View style={[containerStyle, { transform: [{ scale: value.interpolate({
    inputRange: [0, 1], outputRange: [1, 0.97],
  }) }] }]}>
    <Pressable {...props}
      onPressIn={event => { setPressed(true); onPressIn?.(event); }}
      onPressOut={event => { setPressed(false); onPressOut?.(event); }}>
      {highlightColor && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        backgroundColor: highlightColor, opacity: value.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }),
        borderRadius: 12,
      }]} />}
      {children}
    </Pressable>
  </Animated.View>;
}

export function AnimatedFill({ fraction, color }: { fraction: number; color: string }) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  const bounded = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  useEffect(() => {
    if (reduce) { value.setValue(bounded); return; }
    const animation = Animated.timing(value, { toValue: bounded, duration: 460, easing: ease, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [bounded, reduce, value]);
  return <Animated.View style={{ height: '100%', width: '100%', backgroundColor: color,
    transformOrigin: 'left center', transform: [{ scaleX: value }] }} />;
}

export function LoadingShimmer({ color }: { color: string }) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration: 1200,
      easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => { loop.stop(); value.setValue(0); };
  }, [reduce, value]);
  return <View pointerEvents="none" accessible={false} onLayout={event => setWidth(event.nativeEvent.layout.width)}
    style={{ ...StyleSheet.absoluteFill, overflow: 'hidden' }}>
    {!reduce && width > 0 && <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, width: width * 0.3,
      backgroundColor: color, opacity: 0.12, transform: [{ translateX: value.interpolate({
        inputRange: [0, 1], outputRange: [-width * 0.3, width],
      }) }] }} />}
  </View>;
}

export function CountText({ value, format, children }: {
  value: number; format: (value: number) => string; children: (text: string) => ReactNode;
}) {
  const reduce = useReducedMotion();
  const [scalar] = useState(() => new Animated.Value(0));
  const last = useRef(0);
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (reduce || !Number.isFinite(value)) {
      scalar.setValue(Number.isFinite(value) ? value : 0);
      last.current = value;
      const frame = requestAnimationFrame(() => setDisplay(value));
      return () => cancelAnimationFrame(frame);
    }
    const id = scalar.addListener(({ value: next }) => { last.current = next; setDisplay(next); });
    scalar.setValue(Number.isFinite(last.current) ? last.current : value);
    const animation = Animated.timing(scalar, { toValue: value, duration: 420, easing: ease, useNativeDriver: false });
    animation.start();
    return () => { animation.stop(); scalar.removeListener(id); };
  }, [value, reduce, scalar]);
  return <>{children(format(display))}</>;
}

export function SuccessMark({ color }: { color: string }) {
  const reduce = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) { value.setValue(1); return; }
    const animation = Animated.timing(value, { toValue: 1, duration: 300, easing: ease, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [reduce, value]);
  return <View accessible={false} style={{ width: 24, height: 24 }}>
    <Animated.View style={{ position: 'absolute', left: 2, top: 13, width: 9, height: 3,
      backgroundColor: color, borderRadius: 2, transform: [{ rotate: '45deg' }, { scaleX: value }] }} />
    <Animated.View style={{ position: 'absolute', left: 8, top: 10, width: 16, height: 3,
      backgroundColor: color, borderRadius: 2, transform: [{ rotate: '-45deg' }, { scaleX: value.interpolate({
        inputRange: [0, 0.35, 1], outputRange: [0, 0, 1],
      }) }] }} />
  </View>;
}

// Swipe is an optional shortcut; the visible actions remain available to assistive technology.
export type SwipeActionItem = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  icon?: ComponentProps<typeof Feather>['name'];
  color?: string;
};

export function SwipeActions({ children, actions, surfaceColor }: {
  children: ReactNode; surfaceColor: string; actions: SwipeActionItem[];
}) {
  const reduce = useReducedMotion();
  const [offset] = useState(() => new Animated.Value(0));
  const opened = useRef(false);
  const slotWidth = 64;
  const width = Math.min(220, actions.length * slotWidth);
  const snap = (open: boolean) => {
    opened.current = open;
    if (reduce) { offset.setValue(open ? -width : 0); return; }
    Animated.spring(offset, { toValue: open ? -width : 0, damping: 22, stiffness: 230, mass: 0.7, useNativeDriver: true }).start();
  };
  // Gesture callbacks read the ref only when a gesture occurs.
  // eslint-disable-next-line react-hooks/refs
  const responder = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderMove: (_, g) => offset.setValue(Math.max(-width, Math.min(0, (opened.current ? -width : 0) + g.dx))),
    onPanResponderRelease: (_, g) => snap(g.dx < -24 || (opened.current && g.dx < 24)),
    onPanResponderTerminate: () => snap(false),
  });
  useEffect(() => () => offset.stopAnimation(), [offset]);
  return <View style={{ overflow: 'hidden', borderRadius: 14 }}>
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ ...StyleSheet.absoluteFill, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 6, paddingRight: 4 }}>
      {actions.map(action => {
        const bg = action.color ?? (action.destructive ? brand.interaction.destructive : brand.interaction.edit);
        return <Pressable key={action.label} accessibilityRole="button"
          accessibilityLabel={action.label} onPress={() => { snap(false); action.onPress(); }}
          style={{ width: slotWidth - 8, height: '84%', minHeight: 46, borderRadius: 14, justifyContent: 'center', alignItems: 'center',
            backgroundColor: bg }}>
          {action.icon
            ? <Feather name={action.icon} size={19} color={brand.white} />
            : <Animated.Text style={{ color: brand.white, fontFamily: 'Inter_500Medium', fontSize: 12 }}>{action.label}</Animated.Text>}
        </Pressable>;
      })}
    </View>
    <Animated.View {...responder.panHandlers} style={{ backgroundColor: surfaceColor, transform: [{ translateX: offset }] }}>{children}</Animated.View>
  </View>;
}
