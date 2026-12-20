import { Tabs } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FloatingTabBar } from '@/components/FloatingTabBar';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';
import { FloatingNavigationContext } from './FloatingNavigationContext';
import { getFloatingTabGeometry, getMainTab, mainTabs, updateFloatingScroll, type MainTabName, type FloatingScrollState } from './mainTabs';

export function MainAppShell() {
  const { theme: { colors, spacing } } = useTheme();
  const completed = useOnboardingStore((state) => state.onboardingCompleted);
  const [keyboardOpen, setKeyboardOpen] = useState(() => Keyboard.isVisible());
  const scroll = useRef<Partial<Record<MainTabName, FloatingScrollState>>>({});
  const [compactTabs, setCompactTabs] = useState<Partial<Record<MainTabName, boolean>>>({});
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const metrics = getFloatingTabGeometry(width - insets.left - insets.right, fontScale, spacing.control, spacing.xs);
  const showBar = completed && !keyboardOpen;

  useEffect(() => {
    const shown = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hidden = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  const reportScroll = useCallback((tab: MainTabName, offset: number) => {
    const previous = scroll.current[tab] ?? { compact: false, anchor: 0 };
    const next = updateFloatingScroll(previous, offset);
    scroll.current[tab] = next;
    if (next.compact !== previous.compact) {
      setCompactTabs((current) => ({ ...current, [tab]: next.compact }));
    }
  }, []);

  // Reserve the expanded footprint so compact/expanded transitions cannot change the scroll range.
  const bottomClearance = showBar ? metrics.expandedHeight + spacing.md : 0;
  const layout = useMemo(() => ({ bottomClearance, reportScroll }), [bottomClearance, reportScroll]);

  return (
    <FloatingNavigationContext.Provider value={layout}>
      <Tabs
        backBehavior="history"
        screenOptions={{ headerShown: false, animation: 'fade', sceneStyle: { backgroundColor: colors.background } }}
        tabBar={(props) => {
          if (!showBar) return null;
          const tab = getMainTab(props.state.routes[props.state.index]?.name);
          return <FloatingTabBar {...props} compact={tab ? Boolean(compactTabs[tab.name]) : false} metrics={metrics} />;
        }}
      >
        {mainTabs.map((tab) => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
      </Tabs>
    </FloatingNavigationContext.Provider>
  );
}
