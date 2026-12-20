import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ease, motion, useReducedMotion } from '@/motion';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export function OriginMenu({ label, items }: { label: string; items: { label: string; onPress: () => void }[] }) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const trigger = useRef<React.ComponentRef<typeof View>>(null);
  const [frame, setFrame] = useState<{ x: number; y: number }>();
  const [progress] = useState(() => new Animated.Value(0));
  const closing = useRef(false);
  const animation = useRef<Animated.CompositeAnimation | undefined>(undefined);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; animation.current?.stop(); };
  }, []);
  function open() {
    trigger.current?.measureInWindow((x, y, w, h) => {
      if (!mounted.current) return;
      progress.setValue(0);
      closing.current = false;
      setFrame({ x: x + w / 2, y: y + h / 2 });
    });
  }
  function animateIn() {
    if (reduced) { progress.setValue(1); return; }
    animation.current?.stop();
    animation.current = Animated.timing(progress, { toValue: 1, duration: motion.normal, easing: ease, useNativeDriver: true });
    animation.current.start();
  }
  function close(action?: () => void) {
    if (closing.current) return;
    closing.current = true;
    const finish = () => { if (mounted.current) { setFrame(undefined); action?.(); } };
    if (reduced) { finish(); return; }
    animation.current?.stop();
    animation.current = Animated.timing(progress, { toValue: 0, duration: motion.fast, easing: ease, useNativeDriver: true });
    animation.current.start(({ finished }) => { if (finished) finish(); });
  }
  const menuWidth = Math.min(230, width - 32);
  const left = Math.max(16, Math.min(width - menuWidth - 16, (frame?.x ?? 0) - menuWidth + 20));
  const top = Math.max(16, Math.min(height - items.length * 48 - 32, (frame?.y ?? 0) + 18));
  return <>
    <View ref={trigger} collapsable={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: !!frame }}
        onPress={open} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name="more-horizontal" size={22} color={colors.text} />
      </Pressable>
    </View>
    {frame && <Modal transparent statusBarTranslucent animationType="none" onShow={animateIn} onRequestClose={() => close()}>
      <View style={StyleSheet.absoluteFill}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => close()} />
        <Animated.View accessibilityViewIsModal style={{ position: 'absolute', left, top, width: menuWidth,
          backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.card,
          padding: spacing.sm, elevation: 8, opacity: progress,
          transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [frame.x - left - menuWidth / 2, 0] }) },
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [frame.y - top - 24, 0] }) },
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) }] }}>
          {items.map(item => <Pressable key={item.label} accessibilityRole="button" onPress={() => close(item.onPress)}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md }}>
            <AppText>{item.label}</AppText>
          </Pressable>)}
        </Animated.View>
      </View>
    </Modal>}
  </>;
}
