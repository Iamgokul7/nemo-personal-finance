import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { useFonts } from 'expo-font';
import { Animated, NativeModules, Platform, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from '@/motion';
import { themes, type Theme, type ThemeMode } from './theme';
import { systemTypography } from './typography';

const interFonts = {
  Inter_400Regular: require('../../assets/fonts/Inter_400Regular.ttf'),
  Inter_500Medium: require('../../assets/fonts/Inter_500Medium.ttf'),
  Inter_600SemiBold: require('../../assets/fonts/Inter_600SemiBold.ttf'),
};
type NativeReveal = { capture: (x: number, y: number) => Promise<boolean>; reveal: () => void; cancel: () => void };
const nativeReveal = Platform.OS === 'android' ? NativeModules.NemoThemeReveal as NativeReveal | undefined : undefined;
type ThemeContextValue = {
  theme: Theme; setMode: (mode: ThemeMode) => void;
  revealMode: (mode: ThemeMode, origin?: { x: number; y: number }) => Promise<void>;
};
const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: PropsWithChildren) {
  const [mode, setMode] = useState<ThemeMode>('dark');
  const [opacity] = useState(() => new Animated.Value(1));
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const live = useRef(false);
  const version = useRef(0);
  const frames = useRef<number[]>([]);
  useEffect(() => {
    live.current = true;
    const activeFrames = frames.current;
    return () => {
      live.current = false;
      version.current += 1;
      activeFrames.forEach(cancelAnimationFrame);
      activeFrames.length = 0;
      opacity.stopAnimation();
      nativeReveal?.cancel();
    };
  }, [opacity]);
  const revealMode = useCallback(async (next: ThemeMode, origin?: { x: number; y: number }) => {
    const request = ++version.current;
    if (reduce) { nativeReveal?.cancel(); opacity.setValue(1); setMode(next); return; }
    let captured = false;
    try { captured = await nativeReveal?.capture(origin?.x ?? width / 2, origin?.y ?? height / 2) ?? false; } catch { /* crossfade fallback */ }
    if (!live.current || request !== version.current) return;
    if (captured) {
      setMode(next);
      frames.current.push(requestAnimationFrame(() => {
        frames.current.push(requestAnimationFrame(() => { if (live.current && request === version.current) nativeReveal?.reveal(); }));
      }));
    } else {
      // Single live tree; opacity fallback when a native snapshot is unavailable.
      Animated.timing(opacity, { toValue: 0.35, duration: 120, useNativeDriver: true }).start(({ finished }) => {
        if (!finished || !live.current || request !== version.current) return;
        setMode(next);
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      });
    }
  }, [reduce, width, height, opacity]);
  const [fontsReady] = useFonts(interFonts);
  const value = useMemo(() => ({
    theme: fontsReady ? themes[mode] : { ...themes[mode], typography: systemTypography }, setMode, revealMode,
  }), [mode, fontsReady, revealMode]);
  return <ThemeContext.Provider value={value}>
    <View style={{ flex: 1, backgroundColor: themes[mode].colors.background }}>
      <Animated.View style={{ flex: 1, opacity }}>{children}</Animated.View>
    </View>
  </ThemeContext.Provider>;
}
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider.');
  return context;
}
