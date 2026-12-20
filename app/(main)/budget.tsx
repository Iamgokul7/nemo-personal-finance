import { CancelDetail, DetailContext, SharedSurface } from '@/components/SharedSurface';
import Feather from '@expo/vector-icons/Feather';
import { StatementReview } from '@/components/StatementReview';
import { IncomeSourcesCard } from '@/components/IncomeSourcesCard';
import { useTransactionStore } from '@/store/transactionStore';
import { TransactionLedger } from '@/components/TransactionLedger';
import { CategoryBarChart3D } from '@/components/FinancialCharts';
import { useRouter } from 'expo-router';
import { Fragment, useContext, useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { AmountInput, AppButton, AppCard, AppInput, AppText, Divider, EmptyState, ProgressBar, Screen, SectionHeader } from '@/components';
import {
  CATEGORY_EMOJI_CHOICES, categoryNameError, categoryProgress, defaultCategoryEmoji,
  maxCategoryNameLength, parseBudgetAmount, summarizeBudget, type BudgetCategory,
} from '@/finance/budgetModel';
import { useBudgetStore } from '@/store/budgetStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useReminderStore } from '@/store/reminderStore';
import { sendSpendingLimitAlert } from '@/services/notifications/reminderService';
import { localDateKey } from '@/finance/localDate';
import { useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { formatCurrency } from '@/utils/currency';
import { AttentionNotice, FeedbackBanner, HoldConfirm } from '@/components/InteractionFeedback';
import { AnimatedAmount } from '@/components/AnimatedAmount';
import { BudgetAmountSlider } from '@/components/BudgetAmountSlider';
import { MotionReveal, SwipeActions } from '@/motion';

type Editor =
  | { type: 'add'; name: string; amount: string; emoji: string }
  | { type: 'edit'; id: string; amount: string }
  | { type: 'remove'; id: string };

type FormErrors = { name?: string; amount?: string; save?: string };
type FormatAmount = (cents: number) => string;

export default function BudgetScreen() {
  const router = useRouter();
  const { theme: { spacing, colors } } = useTheme();
  const snapshot = useOnboardingStore((state) => state.onboardingCompleted ? state.snapshot : undefined);
  const { source, categories: baseCategories, hydrated, busy, storageError, initializeFromOnboarding,
    updateBudgetLimit, addCategory, removeCategory, renameCategory } = useBudgetStore();
  const transactions = useTransactionStore(state => state.rows);
  const spendingAlerts = useReminderStore(state => state.prefs.spendingAlerts);
  const overBudgetRef = useRef<Set<string> | undefined>(undefined);
  const [editor, setEditor] = useState<Editor>();
  const [errors, setErrors] = useState<FormErrors>({});
  const [notice, setNotice] = useState<string>();
  const [showUnused, setShowUnused] = useState(false);

  useEffect(() => {
    if (snapshot) void initializeFromOnboarding(snapshot);
  }, [snapshot, initializeFromOnboarding]);

  useEffect(() => {
    if (!hydrated || !snapshot || source !== snapshot) return;
    const monthKey = localDateKey().slice(0, 7);
    const currentOver = new Map<string, { name: string; excess: number }>();
    for (const c of baseCategories) {
      const spent = c.actualSpentCents + transactions.filter(row =>
        row.profileId === snapshot.email && row.currency === snapshot.currency && row.type === 'expense' &&
        row.date.startsWith(monthKey) && row.category.toLowerCase() === c.name.toLowerCase()
      ).reduce((sum, row) => sum + row.amountCents, 0);
      if (c.budgetLimitCents > 0 && spent > c.budgetLimitCents) {
        currentOver.set(c.id, { name: c.name, excess: spent - c.budgetLimitCents });
      }
    }
    const previous = overBudgetRef.current;
    overBudgetRef.current = new Set(currentOver.keys());
    if (previous && spendingAlerts) {
      for (const [id, info] of currentOver) {
        if (!previous.has(id)) {
          void sendSpendingLimitAlert(info.name, formatCurrency(info.excess / 100, snapshot.currency));
        }
      }
    }
  }, [hydrated, snapshot, source, baseCategories, transactions, spendingAlerts]);

  if (!snapshot) {
    return (
      <Screen scroll>
        <EmptyState title="Your budget starts with onboarding"
          description="Finish onboarding to bring your monthly spending into Budget."
          action={{ label: 'Return to onboarding', onPress: () => router.replace('/onboarding/welcome') }} />
      </Screen>
    );
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.navigate('/home');
  }

  if (!hydrated || source !== snapshot) {
    return (
      <Screen scroll contentStyle={{ gap: spacing.lg }}>
        <AppButton label="Back" accessibilityLabel="Go back from Budget" variant="text" onPress={back} style={styles.start} />
        <AppText variant="title" accessibilityRole="header">Monthly budget</AppText>
        <AppText accessibilityLiveRegion="polite">{storageError ?? 'Opening your budget…'}</AppText>
        {storageError && <AppButton label="Try again" onPress={() => { void initializeFromOnboarding(snapshot); }} />}
      </Screen>
    );
  }

  const { currency, email: profile } = snapshot;
  const format: FormatAmount = (cents) => formatCurrency(cents / 100, currency);
  const month = localDateKey().slice(0, 7);
  const categories = baseCategories.map(category => ({
    ...category,
    actualSpentCents: category.actualSpentCents + transactions.filter(row =>
      row.profileId === snapshot.email && row.currency === currency && row.type === 'expense' &&
      row.date.startsWith(month) && row.category.toLowerCase() === category.name.toLowerCase()
    ).reduce((sum, row) => sum + row.amountCents, 0),
  }));
  const summary = summarizeBudget(categories);

  function open(next?: Editor) {
    setNotice(undefined);
    setErrors({});
    setEditor(next);
  }

  async function submit() {
    if (!editor || busy) return;
    let error: string | undefined;
    if (editor.type === 'remove') {
      const category = categories.find(c => c.id === editor.id);
      if (category && transactions.some(row => row.profileId === profile && row.currency === currency &&
        row.category.toLowerCase() === category.name.toLowerCase())) {
        error = 'Move or delete recorded transactions in this category before removing it.';
      } else error = await removeCategory(editor.id);
    } else {
      const cents = parseBudgetAmount(editor.amount);
      const name = editor.type === 'add' ? categoryNameError(editor.name, categories) : undefined;
      if (cents === undefined || name) {
        setErrors({
          name,
          amount: cents === undefined
            ? editor.amount.trim()
              ? 'Use a non-negative amount with up to two decimal places and 12 whole digits.'
              : 'Enter a monthly budget amount.'
            : undefined,
        });
        return;
      }
      error = editor.type === 'add'
        ? await addCategory(editor.name, cents, editor.emoji)
        : await updateBudgetLimit(editor.id, cents);
    }
    if (error) {
      setErrors({ save: error });
    } else {
      Keyboard.dismiss();
      open();
      setNotice(editor.type === 'remove' ? 'Category removed.' : 'Budget saved.');
    }
  }

  function renderEditor(category?: BudgetCategory) {
    if (!editor) return null;
    const removing = editor.type === 'remove';
    const adding = editor.type === 'add';
    return (
      <MotionReveal origin style={{ gap: spacing.md }}>
        <SectionHeader title={removing ? `Remove ${category?.name ?? 'category'}?` : adding ? 'New category' : 'Edit monthly budget'} />
        {removing ? (
          <AppText tone="muted">
            {category?.actualSpentCents
              ? 'This removes the custom allocation. The original onboarding spending will still appear in the budget.'
              : 'This removes the custom category and its allocation.'}
          </AppText>
        ) : (
          <>
            {adding && (
              <>
                <AppInput label="Category name" value={editor.name} maxLength={maxCategoryNameLength}
                  error={errors.name} editable={!busy} autoFocus
                  onChangeText={(name) => {
                    setErrors((current) => ({ ...current, name: undefined }));
                    setEditor({ ...editor, name });
                  }} />
                <View style={{ gap: spacing.xs, alignItems: 'center' }}>
                  <AppText variant="caption" tone="muted">Choose emoji</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                    {CATEGORY_EMOJI_CHOICES.map((em) => {
                      const activeEmoji = editor.emoji === em;
                      return (
                        <AppButton
                          key={em}
                          label={em}
                          compact
                          variant={activeEmoji ? 'primary' : 'secondary'}
                          style={{ paddingHorizontal: 10, minHeight: 38 }}
                          onPress={() => setEditor({ ...editor, emoji: em })}
                        />
                      );
                    })}
                  </View>
                </View>
              </>
            )}
            <AmountInput currency={currency} label="Monthly budget amount" value={editor.amount}
              error={errors.amount} editable={!busy} autoFocus={false}
              onChangeText={(amount) => {
                setErrors((current) => ({ ...current, amount: undefined }));
                setEditor({ ...editor, amount });
              }} />
            <BudgetAmountSlider key={category?.id ?? 'new'} value={editor.amount}
              initialCents={category?.budgetLimitCents ?? 0} currency={currency} disabled={busy}
              onChange={amount => { setErrors(current => ({ ...current, amount: undefined })); setEditor({ ...editor, amount }); }} />
          </>
        )}
        {errors.save && <AppText tone="warning" accessibilityLiveRegion="polite">{errors.save}</AppText>}
        {removing ? <HoldConfirm label="Remove category" loading={busy} onConfirm={() => { void submit(); }} />
          : <AppButton label={adding ? 'Add category' : 'Save budget'} loading={busy} onPress={() => { void submit(); }} />}
        {!adding && !removing && category?.isCustom && (
          <RenameCategory category={category} rename={renameCategory} />
        )}
        <CancelDetail disabled={busy} fallback={() => { Keyboard.dismiss(); open(); }} />
      </MotionReveal>
    );
  }

  return (
    <Screen scroll keyboardAvoiding navigationTab="budget" contentStyle={{ gap: spacing.xxl }}>
      <View style={{ gap: spacing.xs, alignItems: 'center' }}>
        <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>Monthly budget</AppText>
        <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>Tap or swipe any category to edit.</AppText>
      </View>
      <StatementReview profile={snapshot.email} currency={currency} categories={categories.map(x => x.name)} />
      <IncomeSourcesCard
        owner={useOnboardingStore.getState().activeUid ?? snapshot.email}
        currency={currency}
        primaryMonthlyIncome={snapshot.monthlyIncome}
      />
      <TransactionLedger profile={snapshot.email} currency={currency} categories={categories.map(x => x.name)} editable />
      <CategoryBarChart3D
        categories={categories.map((c) => ({ ...c, emoji: defaultCategoryEmoji(c.name, c.emoji) }))}
        currency={currency}
        title="Spending by category"
      />
      <AppCard>
        <View style={{ gap: spacing.xs }}>
          <AppText variant="label">Total monthly budget</AppText>
          <AnimatedAmount value={summary.totalBudgetCents} format={format} variant="title" style={styles.numerals} />
          {summary.totalBudgetCents === 0 && (
            <AppText variant="caption" tone="muted">No budget set. Edit an allocation below to start planning.</AppText>
          )}
        </View>
        <Divider />
        <View style={{ gap: spacing.sm }}>
          <BudgetLine label="Total actual spending" value={format(summary.totalActualCents)} />
          <BudgetLine label="Total remaining" value={format(summary.remainingCents)} warn={summary.remainingCents < 0} />
          {summary.remainingCents < 0 && <BudgetLine label="Total over budget" value={format(-summary.remainingCents)} warn />}
          <BudgetLine label="Categories over budget" value={String(summary.overBudgetCount)} warn={summary.overBudgetCount > 0} />
        </View>
      </AppCard>

      {storageError && <AppText tone="warning" accessibilityLiveRegion="polite">{storageError}</AppText>}
      {notice && <FeedbackBanner kind="success" message={notice} />}

      <View style={{ gap: spacing.md, alignItems: 'center' }}>
        <AppText variant="heading" style={{ textAlign: 'center' }}>Categories</AppText>
        {editor?.type === 'add' ? <View style={{ width: '100%' }}><AppCard>{renderEditor()}</AppCard></View> : (
          <AppButton label="Add category" variant="secondary" compact disabled={Boolean(editor)}
            onPress={() => open({ type: 'add', name: '', amount: '', emoji: '✨' })} />
        )}
      </View>

      {categories.some(c => !c.budgetLimitCents && !c.actualSpentCents) && <AppButton
        label={showUnused ? 'Hide unused categories' : 'Show unused categories'} variant="text"
        onPress={() => setShowUnused(!showUnused)} />}
      <AppCard>
        {categories.filter(c => showUnused || c.budgetLimitCents > 0 || c.actualSpentCents > 0 ||
          (editor && editor.type !== 'add' && editor.id === c.id)).map((category, index) => {
          const active = editor && editor.type !== 'add' && editor.id === category.id;
          return (
            <Fragment key={category.id}>
              {index > 0 && <Divider />}
              <SwipeActions surfaceColor={colors.surface} actions={[
                { label: 'Edit', icon: 'edit-2', color: brand.interaction.edit, onPress: () => { if (!editor && !busy) open({ type: 'edit', id: category.id, amount: (category.budgetLimitCents / 100).toFixed(2) }); } },
                ...(category.isCustom ? [{ label: 'Remove', icon: 'trash-2' as const, color: brand.interaction.destructive, destructive: true, onPress: () => {
                  if (!editor && !busy) open({ type: 'remove', id: category.id });
                } }] : []),
              ]}>
                <SharedSurface label={'Edit ' + category.name} active={!!active && editor?.type === 'edit'} busy={busy}
                  disabled={!!editor} onClose={() => open()} onOpen={() => open({ type: 'edit', id: category.id, amount: (category.budgetLimitCents / 100).toFixed(2) })}
                  summary={<CategoryDetails category={category} format={format} />}>
                  {active && renderEditor(category)}
                </SharedSurface>
              </SwipeActions>
              {active && editor?.type === 'remove' && renderEditor(category)}
            </Fragment>
          );
        })}
      </AppCard>
    </Screen>
  );
}

function CategoryDetails({ category, format }: { category: BudgetCategory; format: FormatAmount }) {
  const { theme: { spacing, colors } } = useTheme();
  const inDetail = Boolean(useContext(DetailContext));
  const { remainingCents, progress } = categoryProgress(category);
  const over = remainingCents < 0;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, flex: 1, paddingLeft: inDetail ? 0 : 18 }}>
          <AppText style={{ fontSize: 20 }}>{defaultCategoryEmoji(category.name, category.emoji)}</AppText>
          <AppText variant="heading" numberOfLines={1}>{category.name}</AppText>
        </View>
        {!inDetail && <Feather name="chevron-right" size={18} color={colors.textMuted} />}
      </View>
      <BudgetLine label="Spent" value={format(category.actualSpentCents)} />
      <BudgetLine label="Monthly budget" value={format(category.budgetLimitCents)} />
      <BudgetLine label={over ? 'Overspent' : 'Remaining'} value={format(Math.abs(remainingCents))} warn={over} />
      <ProgressBar progress={progress ?? 0} accessibilityLabel={progress === null
        ? `${category.name}: no budget set`
        : `${category.name} budget used`} />
      {over ? <AttentionNotice message={progress === null ? 'Spending exceeds the allocation.' :
        `${Math.round(category.actualSpentCents / category.budgetLimitCents * 100)}% of budget used · Over budget`} /> :
        <AppText variant="caption" tone="muted">
          {progress === null ? 'No budget set' : `${Math.round(category.actualSpentCents / category.budgetLimitCents * 100)}% of budget used`}
        </AppText>}
    </View>
  );
}

function BudgetLine({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  const { theme: { spacing } } = useTheme();
  return (
    <View style={[styles.row, { columnGap: spacing.md, rowGap: spacing.xs }]}>
      <AppText tone={warn ? 'warning' : 'muted'} style={styles.flexible}>{label}</AppText>
      <AppText variant="label" tone={warn ? 'warning' : 'default'} style={[styles.flexible, styles.numerals]}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  flexible: { flexShrink: 1, maxWidth: '100%' },
  numerals: { fontVariant: ['tabular-nums'] },
});

function RenameCategory({ category, rename }: {
  category: BudgetCategory; rename: (id: string, name: string) => Promise<string | undefined>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string>();
  const transactions = useTransactionStore(state => state.rows);
  async function saveName() {
    if (transactions.some(row => row.category.toLowerCase() === category.name.toLowerCase())) {
      setError('Categories with recorded transactions cannot be renamed.');
      return;
    }
    const result = await rename(category.id, name);
    setError(result);
    if (!result) setEditing(false);
  }
  return editing ? <View>
    <AppInput label="Category name" value={name} onChangeText={setName} maxLength={maxCategoryNameLength} error={error} />
    <AppButton label="Save name" onPress={() => { void saveName(); }} />
    <AppButton label="Cancel" variant="text" onPress={() => { setEditing(false); setError(undefined); }} />
  </View> : <AppButton label="Rename" variant="text" onPress={() => { setName(category.name); setEditing(true); }} />;
}
