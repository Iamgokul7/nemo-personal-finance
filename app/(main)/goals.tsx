import { CancelDetail, DetailContext, SharedSurface } from '@/components/SharedSurface';
import { useRouter } from 'expo-router';
import { useContext, useEffect, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { AmountInput, AppButton, AppCard, AppInput, AppText, Divider, EmptyState, ProgressBar, Screen, SectionHeader, TargetMonthPicker } from '@/components';
import { AnimatedAmount } from '@/components/AnimatedAmount';
import { ConcentricGoalRingsCard, type GoalRingEntry } from '@/components/FinancialCharts';
import { FeedbackBanner, HoldConfirm } from '@/components/InteractionFeedback';
import { currentMonth, maxGoalTitleLength, type Goal, type GoalErrors, type GoalInput, type Month } from '@/finance/goalModel';
import { calculateGoalProgress, summarizeGoals } from '@/finance/goals';
import { parseNonNegativeAmountCents } from '@/finance/money';
import { MotionReveal, SwipeActions } from '@/motion';
import type { Currency } from '@/onboarding/model';
import { useGoalStore } from '@/store/goalStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { profileScope } from '@/store/profileScope';
import { useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { formatCurrency, formatGoalMonth } from '@/utils/currency';

type Editor = { type: 'add' } | { type: 'edit' | 'delete'; id: string };
type FormFields = { title: string; target: string; saved: string; date: string };

function formFields(goal?: Goal): FormFields {
  if (!goal) return { title: '', target: '', saved: '0', date: '' };
  return {
    title: goal.title,
    target: (goal.targetAmountCents / 100).toFixed(2),
    saved: (goal.currentAmountCents / 100).toFixed(2),
    date: goal.targetYear + '-' + String(goal.targetMonth).padStart(2, '0'),
  };
}

export default function GoalsScreen() {
  const router = useRouter();
  const { theme: { spacing, colors } } = useTheme();
  const snapshot = useOnboardingStore((state) => state.onboardingCompleted ? state.snapshot : undefined);
  const { goals, scope, hydrated, busy, storageError, initializeFromOnboarding,
    addGoal, updateGoal, deleteGoal, setPrimaryGoal, togglePauseGoal } = useGoalStore();
  const [editor, setEditor] = useState<Editor>();
  const [fields, setFields] = useState<FormFields>(() => formFields());
  const [errors, setErrors] = useState<GoalErrors>({});
  const [message, setMessage] = useState<string>();
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    if (snapshot) void initializeFromOnboarding(snapshot);
  }, [initializeFromOnboarding, snapshot]);

  if (!snapshot) {
    return (
      <Screen scroll>
        <EmptyState title="No goals yet" description="Finish onboarding to set your currency and start tracking goals."
          action={{ label: 'Return to onboarding', onPress: () => router.replace('/onboarding/welcome') }} />
      </Screen>
    );
  }

  function back() {
    if (router.canGoBack()) router.back();
    else router.navigate('/home');
  }

  if (!hydrated || scope !== profileScope(snapshot)) {
    return (
      <Screen scroll contentStyle={{ gap: spacing.lg }}>
        <AppButton label="Back" accessibilityLabel="Go back from Goals" variant="text" onPress={back} style={styles.start} />
        <AppText variant="title" accessibilityRole="header">Your goals</AppText>
        <AppText accessibilityLiveRegion="polite">{storageError ?? 'Opening your goals…'}</AppText>
        {storageError && <AppButton label="Try again" onPress={() => { void initializeFromOnboarding(snapshot); }} />}
      </Screen>
    );
  }

  const { currency } = snapshot;
  const now = currentMonth(new Date());
  const summary = summarizeGoals(goals, currency, now);
  const ordered = [...goals].sort((left, right) => Number(right.isPrimary) - Number(left.isPrimary));
  const format = (cents: number) => formatCurrency(cents / 100, currency);
  const ringEntries: GoalRingEntry[] = ordered.map((g) => {
    const p = calculateGoalProgress(g, now);
    const fmt = (c: number) => formatCurrency(c / 100, g.currency);
    return {
      id: g.id,
      title: g.title,
      progress: p.progress,
      savedText: fmt(g.currentAmountCents),
      targetText: fmt(g.targetAmountCents),
      subtitle: formatGoalMonth(`${g.targetYear}-${String(g.targetMonth).padStart(2, '0')}`),
      status: p.status,
      paused: g.paused,
    };
  });

  function open(next?: Editor, goal?: Goal) {
    setNotice(undefined);
    setEditor(next);
    setFields(formFields(goal));
    setErrors({});
    setMessage(undefined);
  }

  function cancel() {
    Keyboard.dismiss();
    open();
  }

  async function submit(formCurrency: Currency) {
    if (!editor || busy) return;
    setMessage(undefined);
    let result;
    if (editor.type === 'delete') {
      result = await deleteGoal(editor.id);
    } else {
      const values: GoalInput = {
        title: fields.title,
        targetAmountCents: parseNonNegativeAmountCents(fields.target) ?? NaN,
        currentAmountCents: parseNonNegativeAmountCents(fields.saved) ?? NaN,
        targetMonth: /^\d{4}-\d{2}$/.test(fields.date) ? Number(fields.date.slice(5)) : NaN,
        targetYear: /^\d{4}-\d{2}$/.test(fields.date) ? Number(fields.date.slice(0, 4)) : NaN,
        currency: formCurrency,
      };
      result = editor.type === 'add' ? await addGoal(values) : await updateGoal(editor.id, values);
    }
    if (result.ok) {
      cancel();
      setNotice(editor.type === 'delete' ? 'Goal deleted.' : 'Goal saved.');
    }
    else {
      setErrors(result.errors ?? {});
      setMessage(result.message);
    }
  }

  async function makePrimary(goal: Goal) {
    const result = await setPrimaryGoal(goal.id);
    setMessage(result.ok ? undefined : result.message);
  }

  async function togglePause(goal: Goal) {
    const result = await togglePauseGoal(goal.id);
    setMessage(result.ok ? undefined : result.message);
    if (result.ok) setNotice(goal.paused ? 'Goal resumed.' : 'Goal paused.');
  }

  function editField(field: keyof FormFields, errorField: keyof GoalErrors, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => ({
      ...previous,
      [errorField]: undefined,
      ...(field === 'date' ? { targetYear: undefined } : {}),
      ...(field === 'target' ? { currentAmountCents: undefined } : {}),
    }));
  }

  function renderEditor(goal?: Goal) {
    if (!editor) return null;
    const deleting = editor.type === 'delete';
    const formCurrency = goal?.currency ?? currency;
    return (
      <MotionReveal origin style={{ gap: spacing.md }}>
        <SectionHeader title={deleting ? `Delete ${goal?.title ?? 'goal'}?` : goal ? 'Edit goal' : 'New goal'} />
        {deleting ? (
          <AppText tone="muted">This removes the goal from Goals. Your onboarding snapshot and Budget data will stay as they are.</AppText>
        ) : (
          <>
            <AppInput label="Goal title" value={fields.title} error={errors.title} editable={!busy}
              maxLength={maxGoalTitleLength} autoFocus={!goal} onChangeText={(value) => editField('title', 'title', value)} />
            <AmountInput label="Target amount" currency={formCurrency} value={fields.target} error={errors.targetAmountCents}
              editable={!busy} onChangeText={(value) => editField('target', 'targetAmountCents', value)} />
            <AmountInput label="Amount already saved" currency={formCurrency} value={fields.saved} error={errors.currentAmountCents}
              editable={!busy} onChangeText={(value) => editField('saved', 'currentAmountCents', value)} />
            <TargetMonthPicker value={fields.date} error={errors.targetMonth ?? errors.targetYear}
              onChange={value => editField('date', 'targetMonth', value)} />
          </>
        )}
        {message && <AppText tone="warning" accessibilityLiveRegion="polite">{message}</AppText>}
        {deleting ? <HoldConfirm label="Delete goal" loading={busy} onConfirm={() => { void submit(formCurrency); }} />
          : <AppButton label="Save goal" loading={busy} onPress={() => { void submit(formCurrency); }} />}
        <CancelDetail disabled={busy} fallback={cancel} />
      </MotionReveal>
    );
  }

  return (
    <Screen scroll keyboardAvoiding navigationTab="goals" contentStyle={{ gap: spacing.xl }}>
      <View style={{ gap: spacing.xs, alignItems: 'center' }}>
        <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>Your goals</AppText>
        <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>
          Swipe any goal to pause, edit, or delete.
        </AppText>
      </View>

      {storageError && <AppText tone="warning" accessibilityLiveRegion="polite">{storageError}</AppText>}
      {notice && <FeedbackBanner kind="success" message={notice} />}
      {!editor && message && <AppText tone="warning" accessibilityLiveRegion="polite">{message}</AppText>}

      {ringEntries.length > 0 && (
        <ConcentricGoalRingsCard
          goals={ringEntries}
          title={ringEntries.length === 1 ? 'Active goal' : 'Goal rings'}
        />
      )}

      {goals.length > 0 && (
        <AppCard>
          <SectionHeader title="Goal summary" centered />
          <GoalLine label="Active goals" value={String(summary.activeCount)} />
          <Divider />
          <View style={{ gap: spacing.sm }}>
            <View style={[styles.row, { columnGap: spacing.md }]}>
              <AppText tone="muted">{`Total target (${currency})`}</AppText>
              <AnimatedAmount value={summary.targetCents} format={format} variant="label" style={styles.numerals} />
            </View>
            <View style={[styles.row, { columnGap: spacing.md }]}>
              <AppText tone="muted">Total saved</AppText>
              <AnimatedAmount value={summary.savedCents} format={format} variant="label" tone="success" style={styles.numerals} />
            </View>
            <GoalLine label="Total remaining" value={format(summary.remainingCents)} />
          </View>
          {summary.hasOtherCurrencies && (
            <AppText variant="caption" tone="muted">
              Totals include {currency} goals. Other currencies appear below.
            </AppText>
          )}
          {!editor && <AppButton label="Add a goal" variant="secondary" compact disabled={busy} onPress={() => open({ type: 'add' })} />}
        </AppCard>
      )}

      {editor?.type === 'add' && <AppCard>{renderEditor()}</AppCard>}
      {goals.length === 0 && !editor && (
        <EmptyState title="No goals yet" description="Create a goal to track a target amount and progress."
          action={{ label: 'Create your first goal', onPress: () => open({ type: 'add' }) }} />
      )}

      {ordered.map((goal, index) => (
        <AppCard key={goal.id} revealDelay={Math.min(index, 5) * 45}>
          <SwipeActions surfaceColor={colors.surface} actions={[
            { label: goal.paused ? 'Resume' : 'Pause', icon: goal.paused ? 'play' : 'pause', color: brand.interaction.pause, onPress: () => { if (!editor && !busy) void togglePause(goal); } },
            { label: 'Edit', icon: 'edit-2', color: brand.interaction.edit, onPress: () => { if (!editor && !busy) open({ type: 'edit', id: goal.id }, goal); } },
            { label: 'Delete', icon: 'trash-2', color: brand.interaction.destructive, destructive: true, onPress: () => { if (!editor && !busy) open({ type: 'delete', id: goal.id }, goal); } },
          ]}>
          <SharedSurface label={'Edit ' + goal.title} active={editor?.type === 'edit' && editor.id === goal.id}
            disabled={!!editor} busy={busy} onClose={cancel} onOpen={() => open({ type: 'edit', id: goal.id }, goal)}
            summary={<GoalDetails goal={goal} now={now} accentColor={goal.paused ? colors.textMuted : brand.rings[index % brand.rings.length]} />}>
            {editor?.type === 'edit' && editor.id === goal.id && renderEditor(goal)}
          </SharedSurface>
          {editor?.type === 'delete' && editor.id === goal.id ? (
            <>
              <Divider />
              {renderEditor(goal)}
            </>
          ) : !goal.isPrimary ? (
            <>
              <Divider />
              <AppButton label="Make primary goal" accessibilityLabel={`Make ${goal.title} primary`} variant="text"
                disabled={Boolean(editor) || busy} onPress={() => { void makePrimary(goal); }} />
            </>
          ) : null}
          </SwipeActions>
        </AppCard>
      ))}
    </Screen>
  );
}

function GoalDetails({ goal, now, accentColor }: { goal: Goal; now: Month; accentColor: string }) {
  const { theme: { spacing } } = useTheme();
  const inDetail = useContext(DetailContext);
  const { progress, remainingCents, monthlySavingCents, status } = calculateGoalProgress(goal, now);
  const displayPercent = status === 'Completed' ? 100 : Math.min(99, Math.round(progress * 100));
  const tone = status === 'Overdue' ? 'warning' : status === 'Not started' ? 'muted' : 'accent';
  const format = (cents: number) => formatCurrency(cents / 100, goal.currency);
  const date = formatGoalMonth(`${goal.targetYear}-${String(goal.targetMonth).padStart(2, '0')}`);

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: accentColor }} />
          <AppText variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>{goal.title}</AppText>
        </View>
        <AppText variant="label" tone={goal.paused ? 'muted' : tone} style={styles.numerals}>
          {goal.paused ? 'Paused' : `${displayPercent}%`}
        </AppText>
      </View>
      <AppText variant="label" style={styles.numerals}>{format(goal.currentAmountCents)} of {format(goal.targetAmountCents)}</AppText>
      {!inDetail && <ProgressBar progress={displayPercent / 100} accessibilityLabel={`Progress for ${goal.title}`} />}
      <GoalLine label="Remaining" value={format(remainingCents)} />
      <GoalLine label="Target date" value={date} />
      {!inDetail && <GoalLine label="Monthly pace"
        value={monthlySavingCents === null ? 'Target passed' : format(monthlySavingCents)} />}
    </View>
  );
}

function GoalLine({ label, value }: { label: string; value: string }) {
  const { theme: { spacing } } = useTheme();
  return (
    <View style={[styles.row, { columnGap: spacing.md, rowGap: spacing.xs }]}>
      <AppText tone="muted" style={styles.flexible}>{label}</AppText>
      <AppText variant="label" style={[styles.flexible, styles.numerals]}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  flexible: { flexShrink: 1, maxWidth: '100%' },
  numerals: { fontVariant: ['tabular-nums'] },
});
