import { useMemo, useState } from 'react';
import {
  Platform,
  requireNativeComponent,
  StyleSheet,
  View,
  type NativeSyntheticEvent,
  type ViewProps,
} from 'react-native';

import { AnimatedFill, MotionPressable, MotionReveal } from '@/motion';
import { useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { formatCurrency } from '@/utils/currency';
import { AppCard } from './AppCard';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { DonutRing } from './DonutRing';
import { GlassTrack } from './GlassTrack';

type SelectIndexEvent = NativeSyntheticEvent<{ index: number }>;

type NativeChartProps = ViewProps & {
  itemsJson: string;
  selectedIndex: number;
  darkMode: boolean;
  onSelectIndex?: (event: SelectIndexEvent) => void;
};

const NativeGoalRingsView =
  Platform.OS === 'android'
    ? requireNativeComponent<NativeChartProps>('NemoGoalRingsView')
    : null;

const NativeDonut3DView =
  Platform.OS === 'android'
    ? requireNativeComponent<NativeChartProps>('NemoDonut3DView')
    : null;

const NativeBarChart3DView =
  Platform.OS === 'android'
    ? requireNativeComponent<NativeChartProps>('NemoBarChart3DView')
    : null;

type Slice = { label: string; cents: number; emoji?: string };
export type GoalRingEntry = {
  id: string;
  title: string;
  progress: number;
  savedText: string;
  targetText: string;
  subtitle: string;
  status: string;
  paused?: boolean;
};

const palette = brand.chart;
const ringPalette = brand.rings;
const valid = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);

/**
 * Single 3D tubular goal ring (used in onboarding Step 6 preview).
 */
export function GoalRing({ progress, label, size = 148 }: { progress: number; label: string; size?: number }) {
  const { theme } = useTheme();
  const { colors } = theme;
  const bounded = Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : 0;
  const pct = bounded === 1 ? 100 : Math.min(99, Math.round(bounded * 100));

  const itemsJson = useMemo(
    () => JSON.stringify([{ label, progress: bounded, color: colors.accent }]),
    [label, bounded, colors.accent],
  );

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ width: size, height: size, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}
    >
      {NativeGoalRingsView ? (
        <NativeGoalRingsView
          itemsJson={itemsJson}
          selectedIndex={0}
          darkMode={theme.mode === 'dark'}
          style={{ width: size, height: size }}
        />
      ) : (
        <DonutRing
          size={size}
          thickness={14}
          background={colors.surface}
          track={colors.surfaceMuted}
          segments={[{ key: 'progress', fraction: bounded, color: colors.accent }]}
        />
      )}
    </View>
  );
}

/**
 * Apple Fitness-style Concentric 3D Tubular Goal Activity Rings inside ONE dedicated visual hero box.
 * 1 goal = 1 ring; 2–4 goals = concentric nested rings (Blue, Emerald, Coral, Amber).
 * Tapping any ring or legend pill displays that goal's details directly beneath.
 */
export function ConcentricGoalRingsCard({
  goals,
  title = 'Goal progress',
  onPressHeader,
}: {
  goals: GoalRingEntry[];
  title?: string;
  onPressHeader?: () => void;
}) {
  const { theme } = useTheme();
  const { colors, radius, spacing } = theme;
  const shown = goals.slice(0, 4);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeIdx = Math.min(selectedIdx, Math.max(0, shown.length - 1));
  const current = shown[safeIdx];

  const itemsJson = useMemo(
    () =>
      JSON.stringify(
        shown.map((g, i) => ({
          label: g.title,
          progress: Math.max(0, Math.min(1, Number.isFinite(g.progress) ? g.progress : 0)),
          color: g.paused ? '#64748B' : ringPalette[i % ringPalette.length],
        })),
      ),
    [shown],
  );

  if (shown.length === 0 || !current) return null;
  const ringSize = shown.length === 1 ? 176 : shown.length === 2 ? 194 : 216;
  const activeColor = current.paused ? colors.textMuted : ringPalette[safeIdx % ringPalette.length];

  return (
    <AppCard>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <AppText variant="heading" style={styles.centerText}>{title}</AppText>
        {shown.length > 1 && (
          <AppText variant="caption" tone="muted" style={styles.centerText}>
            Tap a ring to inspect
          </AppText>
        )}
      </View>

      {/* Dedicated recessed visual stage box */}
      <View
        style={{
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: spacing.sm,
          borderRadius: radius.card,
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        {NativeGoalRingsView ? (
          <NativeGoalRingsView
            itemsJson={itemsJson}
            selectedIndex={safeIdx}
            darkMode={theme.mode === 'dark'}
            onSelectIndex={(e) => setSelectedIdx(e.nativeEvent.index)}
            style={{ width: ringSize, height: ringSize }}
          />
        ) : (
          <GoalRing progress={current.progress} label={current.title} size={160} />
        )}
      </View>

      {/* Ring Selector Legend Pills (only when multiple goals exist) */}
      {shown.length > 1 && (
        <View style={styles.pillRow}>
          {shown.map((g, i) => {
            const color = g.paused ? colors.textMuted : ringPalette[i % ringPalette.length];
            const active = i === safeIdx;
            return (
              <MotionPressable
                key={g.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedIdx(i)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: radius.full,
                  backgroundColor: active ? colors.surfaceMuted : colors.transparent,
                  borderWidth: 1,
                  borderColor: active ? color : colors.border,
                }}
              >
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                <AppText variant="caption" style={{ color: active ? colors.text : colors.textMuted }} numberOfLines={1}>
                  {g.title}
                </AppText>
              </MotionPressable>
            );
          })}
        </View>
      )}

      {/* Selected Goal Detail Readout */}
      <MotionReveal replayKey={current.id}>
        <MotionPressable
          disabled={!onPressHeader}
          onPress={onPressHeader}
          style={{ alignItems: 'center', gap: 3, paddingTop: 2 }}
        >
          <AppText variant="heading" style={[styles.centerText, { color: activeColor }]}>
            {current.title}
          </AppText>
          <AppText variant="label" style={[styles.tabNums, styles.centerText]}>
            {current.savedText} of {current.targetText}
          </AppText>
          <AppText variant="caption" tone="muted" style={styles.centerText}>
            {current.paused ? 'Paused' : current.status} · {current.subtitle}
          </AppText>
        </MotionPressable>
      </MotionReveal>
    </AppCard>
  );
}

/**
 * True 3D Extruded Tilted Donut Chart inside its own visual stage box.
 * Tap any slice or breakdown row to pop the 3D slice outward.
 */
export function AllocationChart({ items, format, title }: { items: Slice[]; format: (c: number) => string; title: string }) {
  const { theme } = useTheme();
  const { colors, radius, spacing } = theme;
  const nonZero = items.filter((x) => valid(x.cents) > 0);
  const displayItems = nonZero.length > 0 ? nonZero : items;
  const total = displayItems.reduce((sum, x) => sum + valid(x.cents), 0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeIdx = Math.min(selectedIdx, Math.max(0, displayItems.length - 1));
  const current = displayItems[safeIdx];

  const itemsJson = useMemo(
    () =>
      JSON.stringify(
        displayItems.map((x, i) => ({
          label: x.label,
          value: valid(x.cents),
          color: palette[i % palette.length],
        })),
      ),
    [displayItems],
  );

  return (
    <AppCard>
      <AppText variant="heading" accessibilityRole="header" style={styles.centerText}>{title}</AppText>
      {total <= 0 ? (
        <AppText tone="muted" style={styles.centerText}>No amounts yet.</AppText>
      ) : (
        <>
          <View
            style={{
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.card,
              backgroundColor: colors.surfaceMuted,
              borderWidth: 1,
              borderColor: colors.border,
              paddingVertical: spacing.xs,
            }}
          >
            {NativeDonut3DView ? (
              <NativeDonut3DView
                itemsJson={itemsJson}
                selectedIndex={safeIdx}
                darkMode={theme.mode === 'dark'}
                onSelectIndex={(e) => setSelectedIdx(e.nativeEvent.index)}
                style={{ width: '100%', height: 196 }}
              />
            ) : (
              <DonutRing
                size={164}
                thickness={24}
                background={colors.surface}
                track={colors.surfaceMuted}
                segments={displayItems.map((x, i) => ({
                  key: x.label,
                  selected: i === safeIdx,
                  fraction: valid(x.cents) / total,
                  color: palette[i % palette.length],
                }))}
              />
            )}
            {current && (
              <AppText variant="caption" tone="muted" style={[styles.tabNums, { paddingBottom: 6 }]}>
                {current.label} · {Math.round((valid(current.cents) / total) * 100)}% ({format(valid(current.cents))})
              </AppText>
            )}
          </View>

          <View style={{ gap: spacing.xs }}>
            {displayItems.map((x, i) => {
              const isSelected = i === safeIdx;
              const sliceColor = palette[i % palette.length];
              return (
                <MotionPressable
                  key={x.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => setSelectedIdx(i)}
                  style={{
                    minHeight: 40,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                    paddingHorizontal: spacing.sm,
                    borderRadius: 12,
                    backgroundColor: isSelected ? colors.surfaceMuted : colors.transparent,
                  }}
                >
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: sliceColor }} />
                  <AppText style={{ flex: 1, color: isSelected ? colors.text : colors.textMuted }}>
                    {x.emoji ? `${x.emoji} ` : ''}{x.label}
                  </AppText>
                  <AppText variant="caption" tone="muted" style={styles.tabNums}>
                    {Math.round((valid(x.cents) / total) * 100)}%
                  </AppText>
                  <AppText variant="label" style={styles.tabNums}>{format(valid(x.cents))}</AppText>
                </MotionPressable>
              );
            })}
          </View>
        </>
      )}
    </AppCard>
  );
}

/**
 * True Isometric 3D Extruded Prism Bar Chart on a Frosted 3D Pedestal Base.
 * Auto-fits up to 6 categories cleanly inside its own dedicated visual box (zero clipping).
 */
export function CategoryBarChart3D({
  categories,
  currency,
  title = 'Spending by category',
}: {
  categories: { id: string; name: string; emoji?: string; budgetLimitCents: number; actualSpentCents: number }[];
  currency: 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';
  title?: string;
}) {
  const { theme } = useTheme();
  const { colors, radius } = theme;
  const active = categories.filter((c) => c.budgetLimitCents > 0 || c.actualSpentCents > 0);
  const shown = (active.length > 0 ? active : categories).slice(0, 6);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeIdx = Math.min(selectedIdx, Math.max(0, shown.length - 1));
  const selected = shown[safeIdx];

  const itemsJson = useMemo(() => {
    const compactAmount = (cents: number) => {
      const val = cents / 100;
      if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
      if (val >= 100000 && currency === 'INR') return `${(val / 100000).toFixed(1)}L`;
      if (val >= 1000) return `${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}K`;
      return `${Math.round(val)}`;
    };

    return JSON.stringify(
      shown.map((cat, idx) => {
        const over = cat.actualSpentCents > cat.budgetLimitCents && cat.budgetLimitCents > 0;
        return {
          label: cat.name,
          emoji: cat.emoji ?? '',
          budget: cat.budgetLimitCents,
          spent: cat.actualSpentCents,
          valueText: compactAmount(cat.actualSpentCents),
          color: over ? '#F59E0B' : palette[idx % palette.length],
        };
      }),
    );
  }, [shown, currency]);

  if (shown.length === 0) return null;

  return (
    <AppCard>
      <AppText variant="heading" style={styles.centerText}>{title}</AppText>

      <View
        style={{
          borderRadius: radius.card,
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: colors.border,
          paddingTop: 6,
          overflow: 'hidden',
        }}
      >
        {NativeBarChart3DView ? (
          <NativeBarChart3DView
            itemsJson={itemsJson}
            selectedIndex={safeIdx}
            darkMode={theme.mode === 'dark'}
            onSelectIndex={(e) => setSelectedIdx(e.nativeEvent.index)}
            style={{ width: '100%', height: 224 }}
          />
        ) : null}
      </View>

      {selected && (
        <MotionReveal replayKey={selected.id}>
          <View style={{ alignItems: 'center', gap: 2, paddingTop: 2 }}>
            <AppText variant="label" tone="accent">
              {selected.emoji ? `${selected.emoji} ` : ''}{selected.name}
            </AppText>
            <AppText variant="caption" tone="muted" style={styles.tabNums}>
              Spent {formatCurrency(selected.actualSpentCents / 100, currency)} · Budget {formatCurrency(selected.budgetLimitCents / 100, currency)}
            </AppText>
          </View>
        </MotionReveal>
      )}
    </AppCard>
  );
}

export function ComparisonBars({ rows }: { rows: Slice[] }) {
  const { theme: { colors, spacing } } = useTheme();
  const max = Math.max(0, ...rows.map((r) => valid(r.cents)));
  if (!max) return <AppText tone="muted" style={styles.centerText}>No income or expenses recorded yet.</AppText>;
  return (
    <View style={{ gap: spacing.md }} accessibilityLabel="Current month comparison">
      {rows.map((r, i) => (
        <View key={r.label} style={{ gap: spacing.xs }}>
          <AppText variant="label">{r.label}</AppText>
          <GlassTrack>
            <AnimatedFill fraction={max ? valid(r.cents) / max : 0} color={i === 0 ? colors.success : colors.accent} />
          </GlassTrack>
        </View>
      ))}
    </View>
  );
}

export function BudgetComparison({ categories, format }: {
  categories: { id: string; name: string; budgetLimitCents: number; actualSpentCents: number }[];
  format: (cents: number) => string;
}) {
  const { theme: { colors, spacing } } = useTheme();
  const [selected, select] = useState<string>();
  const current = categories.find((c) => c.id === selected) ?? categories[0];
  if (!current) return <AppCard><AppText tone="muted" style={styles.centerText}>No budget categories yet.</AppText></AppCard>;
  const remaining = current.budgetLimitCents - current.actualSpentCents;
  const scale = Math.max(current.budgetLimitCents, current.actualSpentCents);
  return (
    <AppCard>
      <AppText variant="heading" style={styles.centerText}>Planned vs actual</AppText>
      <ChoiceField label="Category" value={current.id} choices={categories.map((c) => ({ value: c.id, label: c.name }))} onChange={select} />
      {[
        { label: 'Allocated', cents: current.budgetLimitCents, color: colors.accent },
        { label: 'Spent', cents: current.actualSpentCents, color: remaining < 0 ? colors.warning : brand.coin.face },
      ].map((row) => (
        <View key={row.label} style={{ gap: spacing.xs }}>
          <AppText variant="label">{row.label}: {format(row.cents)}</AppText>
          <GlassTrack>
            <AnimatedFill fraction={scale ? row.cents / scale : 0} color={row.color} />
          </GlassTrack>
        </View>
      ))}
      <MotionReveal replayKey={current.id}>
        <AppText style={styles.centerText}>
          {remaining < 0 ? 'Over budget' : 'Remaining'}: {format(Math.abs(remaining))}
        </AppText>
      </MotionReveal>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  centerText: { textAlign: 'center' },
  tabNums: { fontVariant: ['tabular-nums'] },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
