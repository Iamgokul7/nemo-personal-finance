import Feather from '@expo/vector-icons/Feather';
import { useEffect, useState } from 'react';
import { Animated, LayoutAnimation, Pressable, View } from 'react-native';

import { AmountInput, AppButton, AppCard, AppInput, AppText, ChoiceField, Divider } from '@/components';
import { FeedbackBanner, MotionSheet } from '@/components/InteractionFeedback';
import { parseBudgetAmount } from '@/finance/budgetModel';
import { MotionReveal, SwipeActions, useMotionValue } from '@/motion';
import type { Currency } from '@/onboarding/model';
import {
  incomeSourceFrequencies,
  normalizeIncomeToMonthlyCents,
  totalAdditionalMonthlyIncomeCents,
  useIncomeStore,
  type IncomeSource,
  type IncomeSourceFrequency,
} from '@/store/incomeStore';
import { useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { formatCurrency } from '@/utils/currency';

const frequencyChoices = incomeSourceFrequencies.map((value) => ({ value, label: value }));

export function IncomeSourcesCard({
  owner,
  currency,
  primaryMonthlyIncome,
}: {
  owner: string;
  currency: Currency;
  primaryMonthlyIncome: number;
}) {
  const { theme: { colors, spacing } } = useTheme();
  const { sources, load, addSource, updateSource, removeSource, busy } = useIncomeStore();
  const [expanded, setExpanded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<IncomeSource>();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<IncomeSourceFrequency>('Monthly');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const chevron = useMotionValue(expanded ? 1 : 0, 220);

  useEffect(() => {
    void load(owner);
  }, [load, owner]);

  const extraMonthlyCents = totalAdditionalMonthlyIncomeCents(sources);
  const totalMonthly = primaryMonthlyIncome + extraMonthlyCents / 100;

  function openNew() {
    setEditing(undefined);
    setName('');
    setAmount('');
    setFrequency('Monthly');
    setError('');
    setSheetOpen(true);
  }

  function openEdit(src: IncomeSource) {
    setEditing(src);
    setName(src.name);
    setAmount((src.amountCents / 100).toFixed(2).replace(/\.00$/, ''));
    setFrequency(src.frequency);
    setError('');
    setSheetOpen(true);
  }

  async function save() {
    const cents = parseBudgetAmount(amount);
    if (!name.trim()) { setError('Enter an income source name (e.g., Freelance).'); return; }
    if (cents === undefined || cents <= 0) { setError('Enter an amount greater than zero.'); return; }
    const ok = editing
      ? await updateSource(editing.id, { name, amountCents: cents, frequency })
      : await addSource({ name, amountCents: cents, frequency });
    if (ok) {
      setSheetOpen(false);
      setNotice(editing ? 'Income source updated.' : 'Income source added.');
    } else {
      setError('Could not save income source. Please retry.');
    }
  }

  return (
    <AppCard>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Income sources, ${expanded ? 'collapse' : 'expand'}`}
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setExpanded((v) => !v);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 }}
      >
        <View style={{
          width: 36, height: 36, borderRadius: 12,
          backgroundColor: `${colors.success}22`, alignItems: 'center', justifyContent: 'center',
        }}>
          <Feather name="trending-up" size={18} color={colors.success} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <AppText variant="heading" style={{ fontSize: 17, lineHeight: 22 }}>Income sources</AppText>
          <AppText variant="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
            {formatCurrency(totalMonthly, currency)}/mo · {sources.length + 1} {sources.length === 0 ? 'source' : 'sources'}
          </AppText>
        </View>
        <Animated.View style={{
          transform: [{ rotate: chevron.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }],
        }}>
          <Feather name="chevron-down" size={20} color={colors.textMuted} />
        </Animated.View>
      </Pressable>

      {expanded && (
        <MotionReveal origin style={{ gap: spacing.sm, paddingTop: spacing.xs }}>
          <Divider />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="label">Primary income</AppText>
              <AppText variant="caption" tone="muted">From financial profile · edit in Profile</AppText>
            </View>
            <AppText variant="label" tone="success" style={{ fontVariant: ['tabular-nums'] }}>
              +{formatCurrency(primaryMonthlyIncome, currency)}/mo
            </AppText>
          </View>

          {sources.map((src) => {
            const monthlyCents = normalizeIncomeToMonthlyCents(src.amountCents, src.frequency);
            return (
              <View key={src.id}>
                <Divider />
                <SwipeActions
                  surfaceColor={colors.surface}
                  actions={[
                    { label: 'Edit', icon: 'edit-2', color: brand.interaction.edit, onPress: () => { if (!busy) openEdit(src); } },
                    { label: 'Delete', icon: 'trash-2', color: brand.interaction.destructive, onPress: () => { if (!busy) void removeSource(src.id); } },
                  ]}
                >
                  <Pressable
                    onPress={() => openEdit(src)}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 }}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText variant="label">{src.name}</AppText>
                      <AppText variant="caption" tone="muted">
                        {formatCurrency(src.amountCents / 100, currency)} · {src.frequency}
                      </AppText>
                    </View>
                    <AppText variant="label" tone="success" style={{ fontVariant: ['tabular-nums'] }}>
                      +{formatCurrency(monthlyCents / 100, currency)}/mo
                    </AppText>
                  </Pressable>
                </SwipeActions>
              </View>
            );
          })}

          {!!notice && <FeedbackBanner kind="success" message={notice} />}

          <View style={{ alignItems: 'center', paddingTop: 4 }}>
            <AppButton label="Add income source" variant="secondary" compact onPress={openNew} />
          </View>
        </MotionReveal>
      )}

      <MotionSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} label={editing ? 'Edit income source' : 'Add income source'}>
        <AppText variant="heading" style={{ textAlign: 'center' }}>
          {editing ? 'Edit income source' : 'Add income source'}
        </AppText>
        <AppInput label="Source name" placeholder="e.g., Freelance, Rental, Dividends" value={name} onChangeText={setName} maxLength={60} />
        <ChoiceField label="Pay frequency" value={frequency} choices={frequencyChoices} onChange={setFrequency} />
        <AmountInput label={`${frequency} amount`} currency={currency} value={amount} onChangeText={setAmount} />
        {!!error && <FeedbackBanner kind="error" message={error} />}
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs }}>
          <AppButton label={editing ? 'Save changes' : 'Add source'} loading={busy} onPress={() => { void save(); }} />
          <AppButton label="Cancel" variant="text" compact disabled={busy} onPress={() => setSheetOpen(false)} />
        </View>
      </MotionSheet>
    </AppCard>
  );
}
