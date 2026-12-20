import { createContext, useCallback, useContext } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import type { MainTabName } from './mainTabs';

export const FloatingNavigationContext = createContext<{
  bottomClearance: number;
  reportScroll: (tab: MainTabName, offset: number) => void;
} | null>(null);

export function useFloatingNavigation(tab?: MainTabName) {
  const navigation = useContext(FloatingNavigationContext);
  const report = navigation?.reportScroll;
  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (tab) report?.(tab, event.nativeEvent.contentOffset.y);
  }, [report, tab]);

  return { bottomClearance: navigation?.bottomClearance ?? 0, onScroll: tab && report ? onScroll : undefined };
}
