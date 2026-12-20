import { Feather } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Animated, LayoutAnimation, Platform, Pressable, ScrollView, StyleSheet, UIManager, View } from 'react-native';

import { defaultCategoryEmoji } from '@/finance/budgetModel';
import { localDateKey } from '@/finance/localDate';
import { parseNonNegativeAmountCents } from '@/finance/money';
import { MotionPressable, MotionReveal, SwipeActions, useMotionValue } from '@/motion';
import type { Currency } from '@/onboarding/model';
import { useTransactionStore } from '@/store/transactionStore';
import { useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { formatCurrency } from '@/utils/currency';
import { AmountInput } from './AmountInput';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppInput } from './AppInput';
import { AppText } from './AppText';
import { ChoiceField } from './ChoiceField';
import { Divider } from './Divider';
import { FeedbackBanner, HoldConfirm, MotionSheet } from './InteractionFeedback';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type PeriodFilter = 'all' | 'month' | 'week';
type TypeFilter = 'all' | 'expense' | 'income';

export function TransactionLedger({
  profile,
  currency,
  categories,
  editable = false,
  collapsible = true,
}: {
  profile: string;
  currency: Currency;
  categories: string[];
  editable?: boolean;
  collapsible?: boolean;
}) {
  const { rows, load, add, change, error, busy } = useTransactionStore();
  const { theme: { colors, radius, spacing } } = useTheme();
  const [open, setOpen] = useState(!collapsible);
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [date, setDate] = useState(() => localDateKey());
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [editingId, setEditingId] = useState<string>();
  const [deleteId, setDeleteId] = useState<string>();
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const chevronRot = useMotionValue(open ? 1 : 0, 220);

  useEffect(() => {
    void load(profile, currency);
  }, [load, profile, currency]);

  const allScoped = useMemo(
    () =>
      rows
        .filter((r) => r.profileId === profile && r.currency === currency)
        .slice()
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rows, profile, currency],
  );

  const filtered = useMemo(() => {
    const today = localDateKey();
    const monthPrefix = today.slice(0, 7);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const weekCutoff = localDateKey(weekAgo);

    return allScoped.filter((r) => {
      if (period === 'month' && !r.date.startsWith(monthPrefix)) return false;
      if (period === 'week' && r.date < weekCutoff) return false;
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && r.category.toLowerCase() !== categoryFilter.toLowerCase()) return false;
      return true;
    });
  }, [allScoped, period, typeFilter, categoryFilter]);

  const totalSpentCents = useMemo(
    () => allScoped.filter((r) => r.type === 'expense').reduce((sum, r) => sum + r.amountCents, 0),
    [allScoped],
  );

  const usedCategories = useMemo(
    () => [...new Set(allScoped.map((r) => r.category))],
    [allScoped],
  );

  function toggleOpen() {
    if (!collapsible) return;
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((prev) => !prev);
  }

  function closeSheet() {
    setSheetOpen(false);
    setEditingId(undefined);
    setAmount('');
    setDescription('');
    setCategory('');
    setMessage('');
  }

  function beginNew() {
    setEditingId(undefined);
    setAmount('');
    setDescription('');
    setCategory(categories[0] ?? '');
    setDate(localDateKey());
    setType('expense');
    setMessage('');
    setNotice('');
    setSheetOpen(true);
  }

  function beginEdit(r: (typeof rows)[number]) {
    setEditingId(r.id);
    setAmount((r.amountCents / 100).toFixed(2));
    setDescription(r.description);
    setCategory(r.category);
    setDate(r.date);
    setType(r.type);
    setMessage('');
    setNotice('');
    setSheetOpen(true);
  }

  async function save() {
    const cents = parseNonNegativeAmountCents(amount);
    const chosen = category || categories[0];
    if (!cents || !description.trim() || !chosen) {
      setMessage('Enter a positive amount, description, and category.');
      return;
    }
    const row = {
      id: editingId ?? (Date.now().toString(36) + Math.random().toString(36).slice(2)),
      profileId: profile,
      currency,
      amountCents: cents,
      date,
      description: description.trim(),
      category: chosen,
      type,
      source: editingId ? (rows.find((x) => x.id === editingId)?.source ?? 'manual') : ('manual' as const),
      sourceFile: editingId ? rows.find((x) => x.id === editingId)?.sourceFile : undefined,
    };
    const ok = editingId ? await change(editingId, row) : await add(row);
    if (ok) {
      closeSheet();
      setNotice('Transaction saved.');
      if (!open) setOpen(true);
    } else {
      setMessage('Could not save. Check the date, values, and duplicates.');
    }
  }

  const headerSubtitle = allScoped.length === 0
    ? 'No transactions recorded yet'
    : `${allScoped.length} transaction${allScoped.length === 1 ? '' : 's'} · ${formatCurrency(totalSpentCents / 100, currency)} spent`;

  return (
    <AppCard>
      <Pressable
        accessibilityRole={collapsible ? 'button' : undefined}
        accessibilityState={collapsible ? { expanded: open } : undefined}
        accessibilityLabel={`Recent transactions, ${headerSubtitle}`}
        disabled={!collapsible}
        onPress={toggleOpen}
        style={styles.accordionHeader}
      >
        <View style={[styles.headerIcon, { backgroundColor: `${colors.accent}22` }]}>
          <Feather name="list" size={18} color={colors.accent} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <AppText variant="heading" style={{ fontSize: 17, lineHeight: 22 }}>Recent transactions</AppText>
          <AppText variant="caption" tone="muted" style={styles.tabNums}>{headerSubtitle}</AppText>
        </View>
        {collapsible && (
          <Animated.View style={{
            transform: [{ rotate: chevronRot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }],
          }}>
            <Feather name="chevron-down" size={20} color={colors.textMuted} />
          </Animated.View>
        )}
      </Pressable>

      {notice && <FeedbackBanner kind="success" message={notice} />}

      {open && (
        <MotionReveal origin style={{ gap: spacing.sm }}>
          <Divider />

          {error && (
            <View style={{ alignItems: 'center', gap: 6 }}>
              <AppText tone="warning" style={styles.center}>{error}</AppText>
              <AppButton label="Reload" variant="text" compact onPress={() => { void load(profile, currency); }} />
            </View>
          )}

          {/* Period, Type & Category Filter Pills */}
          {allScoped.length > 0 && (
            <View style={{ gap: spacing.xs }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {([
                  ['all', 'All time'],
                  ['month', 'This month'],
                  ['week', 'Last 7d'],
                ] as const).map(([key, label]) => {
                  const active = period === key;
                  return (
                    <MotionPressable
                      key={key}
                      onPress={() => setPeriod(key)}
                      style={[styles.filterPill, {
                        borderRadius: radius.full,
                        borderColor: active ? colors.accent : colors.border,
                        backgroundColor: active ? colors.accent : colors.surfaceMuted,
                      }]}
                    >
                      <AppText variant="caption" tone={active ? 'onAccent' : 'muted'}>{label}</AppText>
                    </MotionPressable>
                  );
                })}
                {([
                  ['all', 'All'],
                  ['expense', 'Expenses'],
                  ['income', 'Income'],
                ] as const).map(([key, label]) => {
                  const active = typeFilter === key;
                  return (
                    <MotionPressable
                      key={`t-${key}`}
                      onPress={() => setTypeFilter(key)}
                      style={[styles.filterPill, {
                        borderRadius: radius.full,
                        borderColor: active ? colors.accent : colors.border,
                        backgroundColor: active ? colors.surfaceMuted : colors.transparent,
                      }]}
                    >
                      <AppText variant="caption" tone={active ? 'accent' : 'muted'}>{label}</AppText>
                    </MotionPressable>
                  );
                })}
              </ScrollView>

              {usedCategories.length > 1 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <MotionPressable
                    onPress={() => setCategoryFilter('all')}
                    style={[styles.filterPill, {
                      borderRadius: radius.full,
                      borderColor: categoryFilter === 'all' ? colors.accent : colors.border,
                      backgroundColor: categoryFilter === 'all' ? colors.surfaceMuted : colors.transparent,
                    }]}
                  >
                    <AppText variant="caption" tone={categoryFilter === 'all' ? 'accent' : 'muted'}>All categories</AppText>
                  </MotionPressable>
                  {usedCategories.map((cat) => {
                    const active = categoryFilter === cat;
                    return (
                      <MotionPressable
                        key={cat}
                        onPress={() => setCategoryFilter(cat)}
                        style={[styles.filterPill, {
                          borderRadius: radius.full,
                          borderColor: active ? colors.accent : colors.border,
                          backgroundColor: active ? colors.surfaceMuted : colors.transparent,
                        }]}
                      >
                        <AppText variant="caption" tone={active ? 'accent' : 'muted'}>
                          {defaultCategoryEmoji(cat)} {cat}
                        </AppText>
                      </MotionPressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          )}

          {filtered.length ? (
            filtered
              .slice(0, editable ? undefined : 5)
              .map((r, index) => (
                <View key={r.id}>
                  {index > 0 && <Divider />}
                  {editable ? (
                    <SwipeActions
                      surfaceColor={colors.surface}
                      actions={[
                        { label: 'Edit', icon: 'edit-2', color: brand.interaction.edit, onPress: () => { if (!busy) beginEdit(r); } },
                        { label: 'Delete', icon: 'trash-2', color: brand.interaction.destructive, destructive: true, onPress: () => { if (!busy) setDeleteId(r.id); } },
                      ]}
                    >
                      <View style={styles.txRow}>
                        <AppText style={{ fontSize: 18 }}>{defaultCategoryEmoji(r.category)}</AppText>
                        <View style={{ flex: 1, gap: 1 }}>
                          <AppText variant="label" numberOfLines={1}>{r.description}</AppText>
                          <AppText variant="caption" tone="muted">{r.date} · {r.category}</AppText>
                        </View>
                        <AppText variant="label" tone={r.type === 'income' ? 'success' : 'default'} style={styles.tabNums}>
                          {r.type === 'income' ? '+' : '−'}{formatCurrency(r.amountCents / 100, currency)}
                        </AppText>
                      </View>
                    </SwipeActions>
                  ) : (
                    <View style={styles.txRow}>
                      <AppText style={{ fontSize: 18 }}>{defaultCategoryEmoji(r.category)}</AppText>
                      <View style={{ flex: 1, gap: 1 }}>
                        <AppText variant="label" numberOfLines={1}>{r.description}</AppText>
                        <AppText variant="caption" tone="muted">{r.date} · {r.category}</AppText>
                      </View>
                      <AppText variant="label" tone={r.type === 'income' ? 'success' : 'default'} style={styles.tabNums}>
                        {r.type === 'income' ? '+' : '−'}{formatCurrency(r.amountCents / 100, currency)}
                      </AppText>
                    </View>
                  )}

                  {deleteId === r.id && (
                    <View style={[styles.centerRow, { paddingTop: spacing.xs }]}>
                      <HoldConfirm
                        label="Delete"
                        loading={busy}
                        onConfirm={() => {
                          void change(r.id).then((ok) => {
                            if (ok) { setDeleteId(undefined); setNotice('Transaction deleted.'); }
                          });
                        }}
                      />
                      <AppButton label="Cancel" variant="text" compact onPress={() => setDeleteId(undefined)} />
                    </View>
                  )}
                </View>
              ))
          ) : (
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 10 }}>
              <AppText variant="caption" tone="muted">
                {allScoped.length ? 'No transactions match this filter.' : 'No transactions recorded yet.'}
              </AppText>
            </View>
          )}
        </MotionReveal>
      )}

      {editable && (
        <View style={{ alignItems: 'center', paddingTop: spacing.xs }}>
          <AppButton label="Add transaction" variant="secondary" compact onPress={beginNew} />
        </View>
      )}

      <MotionSheet visible={sheetOpen} onClose={closeSheet} label={editingId ? 'Edit transaction' : 'New transaction'}>
        <AppText variant="heading" style={styles.center}>
          {editingId ? 'Edit transaction' : 'Add transaction'}
        </AppText>
        <ChoiceField
          label="Type"
          value={type}
          choices={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
          onChange={setType}
        />
        <AppInput label="Description" value={description} onChangeText={setDescription} maxLength={120} />
        <AmountInput label="Amount" currency={currency} value={amount} onChangeText={setAmount} />
        <AppInput label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} maxLength={10} />
        {categories.length > 0 && (
          <ChoiceField
            label="Category"
            value={category || categories[0]}
            choices={categories.map((value) => ({
              value,
              label: `${defaultCategoryEmoji(value)} ${value}`,
            }))}
            onChange={setCategory}
          />
        )}
        {!!message && <FeedbackBanner kind="error" message={message} />}
        <View style={{ gap: spacing.sm, paddingTop: spacing.sm, alignItems: 'center' }}>
          <AppButton label="Save transaction" loading={busy} onPress={() => { void save(); }} />
          <AppButton label="Cancel" variant="text" compact disabled={busy} onPress={closeSheet} />
        </View>
      </MotionSheet>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  accordionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  headerIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  filterPill: { paddingHorizontal: 11, paddingVertical: 5, borderWidth: 1, justifyContent: 'center' },
  center: { textAlign: 'center' },
  centerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: 4 },
  tabNums: { fontVariant: ['tabular-nums'] },
});
