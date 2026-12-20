export const mainTabs = [
  { name: 'home', href: '/home', label: 'Home', icon: 'home' },
  { name: 'budget', href: '/budget', label: 'Budget', icon: 'pie-chart' },
  { name: 'goals', href: '/goals', label: 'Goals', icon: 'flag' },
  { name: 'assistant', href: '/assistant', label: 'Ask Nemo', icon: 'message-circle' },
  { name: 'profile', href: '/profile', label: 'Profile', icon: 'user' },
] as const;

export type MainTab = (typeof mainTabs)[number];
export type MainTabName = MainTab['name'];

export function getMainTab(nameOrPath: string | undefined) {
  return mainTabs.find((tab) => tab.name === nameOrPath || tab.href === nameOrPath);
}

export type FloatingScrollState = { compact: boolean; anchor: number };

export function updateFloatingScroll(previous: FloatingScrollState, y: number): FloatingScrollState {
  if (!Number.isFinite(y)) return previous;
  if (y <= 24) return { compact: false, anchor: Math.max(0, y) };

  if (previous.compact) {
    const peak = Math.max(previous.anchor, y);
    return peak - y >= 18 ? { compact: false, anchor: y } : { compact: true, anchor: peak };
  }

  const trough = Math.min(previous.anchor, y);
  return y >= 72 && y - trough >= 28 ? { compact: true, anchor: y } : { compact: false, anchor: trough };
}

export const tabLabelScale = 1.35;

export function getFloatingTabGeometry(width: number, fontScale: number, control: number, padding: number) {
  const minimumWidth = mainTabs.length * control + padding * 2 + 2;
  const available = Math.max(0, width);
  const expandedWidth = Math.min(440, available - Math.min(padding * 2, Math.max(0, available - minimumWidth)));
  const compactWidth = Math.min(expandedWidth, Math.max(minimumWidth, expandedWidth - 28));
  const labelHeight = Math.ceil(30 * Math.min(tabLabelScale, Math.max(1, fontScale)));
  const compactHeight = control + padding * 2 + 2;

  return { expandedWidth, compactWidth, expandedHeight: compactHeight + labelHeight - 8, compactHeight, labelHeight };
}
