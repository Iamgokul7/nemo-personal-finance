import Feather from '@expo/vector-icons/Feather';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, Vibration, View,
  type GestureResponderEvent,
} from 'react-native';

import { MotionPressable, useMotionValue } from '@/motion';
import { getMainTab, mainTabs, type getFloatingTabGeometry } from '@/navigation/mainTabs';
import { useTheme } from '@/theme';

type FloaterProps = BottomTabBarProps & {
  compact: boolean;
  metrics: ReturnType<typeof getFloatingTabGeometry>;
};

export function FloatingTabBar({ state, emitter, navigateToTab, insets, compact, metrics }: FloaterProps) {
  const { theme: { colors, radius, spacing, shadows } } = useTheme();
  const [motion] = useState(() => new Animated.Value(compact ? 1 : 0));
  const [reduceMotion, setReduceMotion] = useState(false);
  const [dragIndex, setDragIndex] = useState<number>();
  const active = getMainTab(state.routes[state.index]?.name)?.name;
  const activeIdx = Math.max(0, mainTabs.findIndex((tab) => tab.name === active));
  const barWidth = compact ? metrics.compactWidth : metrics.expandedWidth;
  const inset = 5;
  const tabWidth = (barWidth - inset * 2 - 2) / mainTabs.length;
  const displayIdx = dragIndex ?? activeIdx;
  const indicator = useMotionValue(displayIdx * tabWidth, 210);
  const barLeftRef = useRef(0);
  const dragStartRef = useRef<{ x: number; y: number } | undefined>(undefined);

  function indexFromPageX(pageX: number) {
    if (tabWidth <= 0) return activeIdx;
    const localX = pageX - barLeftRef.current - spacing.xs;
    return Math.max(0, Math.min(mainTabs.length - 1, Math.floor(localX / tabWidth)));
  }

  function handleMoveShouldSetResponder(event: GestureResponderEvent) {
    const start = dragStartRef.current;
    if (!start) {
      dragStartRef.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      return false;
    }
    const dx = Math.abs(event.nativeEvent.pageX - start.x);
    const dy = Math.abs(event.nativeEvent.pageY - start.y);
    return dx >= 18 && dx > dy * 1.3;
  }

  function handleResponderMove(event: GestureResponderEvent) {
    const next = indexFromPageX(event.nativeEvent.pageX);
    setDragIndex((prev) => {
      if (prev !== next && Platform.OS === 'android' && !reduceMotion) {
        Vibration.vibrate(6);
      }
      return next;
    });
  }

  function handleResponderRelease(event: GestureResponderEvent) {
    dragStartRef.current = undefined;
    const targetIdx = indexFromPageX(event.nativeEvent.pageX);
    const targetTab = mainTabs[targetIdx];
    const route = state.routes.find(({ name }) => name === targetTab.name);
    setDragIndex(undefined);
    if (route) {
      const tabEvent = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (active !== targetTab.name && !tabEvent.defaultPrevented) {
        navigateToTab(route.key);
      }
    }
  }

  function handleResponderTerminate() {
    dragStartRef.current = undefined;
    setDragIndex(undefined);
  }

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const toValue = compact ? 1 : 0;
    if (reduceMotion) {
      motion.setValue(toValue);
      return;
    }
    const animation = Animated.timing(motion, {
      toValue, duration: 170, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [compact, motion, reduceMotion]);

  return (
    <View pointerEvents="box-none" style={[styles.position, {
      bottom: insets.bottom + spacing.md, left: insets.left, right: insets.right,
    }]}>
      <Animated.View
        role="tablist"
        accessibilityLabel="Main navigation"
        onLayout={(event) => {
          const target = event.currentTarget;
          if (typeof target !== 'number' && 'measureInWindow' in target) {
            target.measureInWindow((x: number) => { barLeftRef.current = x; });
          }
        }}
        onMoveShouldSetResponder={handleMoveShouldSetResponder}
        onResponderMove={handleResponderMove}
        onResponderRelease={handleResponderRelease}
        onResponderTerminate={handleResponderTerminate}
        style={[
          styles.pill, shadows.floating,
          {
            borderRadius: radius.full,
            borderColor: colors.border,
            backgroundColor: colors.navigationSurface,
            padding: inset,
            overflow: 'hidden',
            width: motion.interpolate({ inputRange: [0, 1], outputRange: [metrics.expandedWidth, metrics.compactWidth] }),
            height: motion.interpolate({ inputRange: [0, 1], outputRange: [metrics.expandedHeight, metrics.compactHeight] }),
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', left: inset, top: inset, bottom: inset,
            width: tabWidth, borderRadius: radius.full, backgroundColor: colors.surfaceMuted,
            borderWidth: 1, borderColor: colors.border,
            transform: [{ translateX: indicator }],
          }}
        />
        {mainTabs.map((tab, index) => {
          const route = state.routes.find(({ name }) => name === tab.name);
          if (!route) return null;
          const selected = displayIdx === index;
          return (
            <MotionPressable
              key={tab.name}
              containerStyle={styles.tab}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: active === tab.name }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (active !== tab.name && !event.defaultPrevented) {
                  if (Platform.OS === 'android' && !reduceMotion) Vibration.vibrate(6);
                  navigateToTab(route.key);
                }
              }}
              style={({ pressed }) => [
                styles.tab,
                {
                  alignSelf: 'stretch',
                  borderRadius: radius.full,
                  minHeight: 44,
                  backgroundColor: pressed ? colors.surfaceMuted : colors.transparent,
                },
              ]}
            >
              <View aria-hidden style={styles.tabContent}>
                <TabIcon name={tab.icon} selected={selected} />
                {!compact && (
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.1}
                    style={[
                      styles.labelText,
                      { color: selected ? colors.accent : colors.textMuted },
                    ]}
                  >
                    {tab.label}
                  </Text>
                )}
              </View>
            </MotionPressable>
          );
        })}
      </Animated.View>
    </View>
  );
}

function TabIcon({ name, selected }: { name: React.ComponentProps<typeof Feather>['name']; selected: boolean }) {
  const { theme: { colors } } = useTheme();
  const scale = useMotionValue(selected ? 1 : 0, 180);
  return (
    <Animated.View style={{ transform: [{ scale: scale.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.08] }) }] }}>
      <Feather name={name} size={20} color={selected ? colors.accent : colors.textMuted} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  position: { position: 'absolute', alignItems: 'center', zIndex: 5 },
  pill: { borderWidth: 1, flexDirection: 'row', alignItems: 'stretch' },
  tab: { flex: 1, minWidth: 0, justifyContent: 'center', alignItems: 'center' },
  tabContent: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  labelText: { textAlign: 'center', fontSize: 10, lineHeight: 13, fontFamily: 'Inter_600SemiBold' },
});
