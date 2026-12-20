import { Feather } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, LayoutAnimation, Platform, Pressable, StyleSheet, UIManager, View } from 'react-native';

import { AmountInput, AppButton, AppCard, AppInput, AppText, ChoiceField, Divider, EmptyState, Screen } from '@/components';
import { AvatarPicker } from '@/components/AvatarPicker';
import { FeedbackBanner, HoldConfirm, MotionSheet, MotionToggle } from '@/components/InteractionFeedback';
import { OriginMenu } from '@/components/OriginMenu';
import { MotionReveal, useMotionValue } from '@/motion';
import { financialChallenges, frequencies, type NemoAvatar } from '@/onboarding/model';
import { remoteAssistantAvailable } from '@/services/ai';
import { scheduleTestReminder, type ReminderPreferences } from '@/services/notifications/reminderService';
import { cloudSyncConfigured, useCloudSyncStore } from '@/services/sync/cloudSync';
import { useAssistantStore } from '@/store/assistantStore';
import { useLocalSession } from '@/store/localSessionStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useReminderStore } from '@/store/reminderStore';
import { useTransactionStore } from '@/store/transactionStore';
import { useTheme, type ThemeMode } from '@/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const reminderItems: { key: keyof ReminderPreferences; label: string; icon: React.ComponentProps<typeof Feather>['name']; tint: string }[] = [
  { key: 'budgetReminders', label: 'Budget check-ins', icon: 'pie-chart', tint: '#7C5CFF' },
  { key: 'savingsReminders', label: 'Savings goals', icon: 'flag', tint: '#3B82F6' },
  { key: 'spendingAlerts', label: 'Spending limit alerts', icon: 'alert-circle', tint: '#F59E0B' },
  { key: 'monthlySummary', label: 'Monthly summary', icon: 'bar-chart-2', tint: '#22C55E' },
];

const frequencyChoices = frequencies.map((value) => ({ value, label: value }));
const challengeChoices = financialChallenges.map((value) => ({ value, label: value }));

export default function ProfileScreen() {
  const router = useRouter();
  const session = useLocalSession();
  const { theme: { colors, radius, spacing }, revealMode } = useTheme();
  const profile = useOnboardingStore((state) => state.onboardingCompleted ? state.snapshot : undefined);
  const draft = useOnboardingStore((state) => state.draft);
  const themeMode = draft.theme;
  const setThemePreference = useOnboardingStore((state) => state.setThemePreference);
  const setAvatarPreference = useOnboardingStore((state) => state.setAvatarPreference);
  const setDisplayName = useOnboardingStore((state) => state.setDisplayName);
  const updateFinancialProfile = useOnboardingStore((state) => state.updateFinancialProfile);
  const { prefs, hydrate: hydrateReminders, setPreference, busy: reminderBusy, error: reminderError } = useReminderStore();
  const clearAllConversations = useAssistantStore((state) => state.clearAllConversations);
  const remoteOptIn = useAssistantStore((state) => state.remoteOptIn);
  const setRemoteOptIn = useAssistantStore((state) => state.setRemoteOptIn);
  const cloudSync = useCloudSyncStore();
  const { rows: txRows, load: loadTx, removeBySourceFile, busy: txBusy } = useTransactionStore();

  const [savingTheme, setSavingTheme] = useState(false);
  const [themeError, setThemeError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [nameSaved, setNameSaved] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [clearChatOpen, setClearChatOpen] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [chatNotice, setChatNotice] = useState('');
  const [testNotice, setTestNotice] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [removingFile, setRemovingFile] = useState<string>();
  const [fileNotice, setFileNotice] = useState('');

  // Financial Profile Editor Sheet
  const [finSheetOpen, setFinSheetOpen] = useState(false);
  const [finIncome, setFinIncome] = useState('');
  const [finFreq, setFinFreq] = useState(draft.incomeFrequency);
  const [finFixed, setFinFixed] = useState('');
  const [finVar, setFinVar] = useState('');
  const [finCurrSave, setFinCurrSave] = useState('');
  const [finPlanSave, setFinPlanSave] = useState('');
  const [finExistingDebt, setFinExistingDebt] = useState('');
  const [finDebt, setFinDebt] = useState('');
  const [finChallenge, setFinChallenge] = useState<string | undefined>(draft.financialChallenge);
  const [finSaving, setFinSaving] = useState(false);
  const [finError, setFinError] = useState('');

  useEffect(() => {
    void hydrateReminders();
  }, [hydrateReminders]);

  useEffect(() => {
    if (profile) void loadTx(profile.email, profile.currency);
  }, [profile, loadTx]);

  const importedFiles = useMemo(() => {
    if (!profile) return [];
    const counts = new Map<string, number>();
    for (const r of txRows) {
      if (r.profileId === profile.email && r.currency === profile.currency && r.source === 'statement' && r.sourceFile) {
        counts.set(r.sourceFile, (counts.get(r.sourceFile) ?? 0) + 1);
      }
    }
    return [...counts.entries()].map(([fileName, count]) => ({ name: fileName, count }));
  }, [txRows, profile]);

  function toggleSection(setter: (fn: (prev: boolean) => boolean) => void) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setter((prev) => !prev);
  }

  function openFinancialSheet() {
    setFinIncome(draft.income);
    setFinFreq(draft.incomeFrequency);
    setFinFixed(draft.fixedExpenses);
    setFinVar(draft.variableExpenses);
    setFinCurrSave(draft.currentSavings);
    setFinPlanSave(draft.plannedMonthlySavings);
    setFinExistingDebt(draft.existingDebt ?? '');
    setFinDebt(draft.monthlyDebt ?? '');
    setFinChallenge(draft.financialChallenge);
    setFinError('');
    setFinSheetOpen(true);
  }

  async function saveFinancialSheet() {
    if (finSaving) return;
    setFinSaving(true);
    setFinError('');
    const ok = await updateFinancialProfile({
      income: finIncome,
      incomeFrequency: finFreq,
      fixedExpenses: finFixed,
      variableExpenses: finVar,
      currentSavings: finCurrSave,
      plannedMonthlySavings: finPlanSave,
      existingDebt: finExistingDebt,
      monthlyDebt: finDebt,
      financialChallenge: finChallenge,
    });
    setFinSaving(false);
    if (ok) {
      setFinSheetOpen(false);
      setChatNotice('Financial profile updated.');
    } else {
      setFinError('Check that income is positive and all amounts are valid numbers.');
    }
  }

  async function saveName() {
    if (savingName) return;
    if (!name.trim()) { setNameError('Enter a display name.'); return; }
    setSavingName(true);
    const saved = await setDisplayName(name);
    setSavingName(false);
    if (!saved) { setNameError('Could not save your name. Try again.'); return; }
    setEditingName(false); setNameSaved(true); setNameError('');
  }

  async function changeAvatar(avatar: NemoAvatar) {
    if (savingAvatar) return;
    setSavingAvatar(true);
    setAvatarError(!await setAvatarPreference(avatar));
    setSavingAvatar(false);
  }

  async function changeTheme(mode: ThemeMode, origin?: { x: number; y: number }) {
    if (savingTheme || mode === themeMode) return;
    setThemeError(false);
    setSavingTheme(true);
    await revealMode(mode, origin);
    const saved = await setThemePreference(mode);
    setThemeError(!saved);
    if (!saved) await revealMode(themeMode, origin);
    setSavingTheme(false);
  }

  async function triggerTestReminder() {
    setTestNotice('');
    const ok = await scheduleTestReminder(5);
    setTestNotice(ok ? 'Test reminder scheduled — close Nemo to see it in 5 seconds.' : 'Allow notification permission first.');
  }

  if (!profile) {
    return (
      <Screen scroll>
        <EmptyState
          title="Your profile is incomplete"
          description="Finish onboarding to view your saved profile."
          action={{ label: 'Return to onboarding', onPress: () => router.replace('/onboarding/welcome') }}
        />
      </Screen>
    );
  }

  const version = Constants.expoConfig?.version;
  const activeReminders = reminderItems.filter((item) => prefs[item.key]).length;

  return (
    <Screen scroll navigationTab="profile" contentStyle={{ gap: spacing.lg }}>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">Profile</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <ThemeSunMoonToggle
            mode={themeMode}
            disabled={savingTheme}
            onToggle={(next, origin) => { void changeTheme(next, origin); }}
          />
          <OriginMenu label="Profile menu" items={[
            { label: 'Edit display name', onPress: () => { setName(profile.name); setNameError(''); setNameSaved(false); setEditingName(true); } },
            { label: 'Update financial profile', onPress: openFinancialSheet },
            { label: 'Privacy & data', onPress: () => setPrivacyOpen(true) },
          ]} />
        </View>
      </View>

      <AppCard>
        <AvatarPicker value={profile.avatar} disabled={savingAvatar} onChange={(avatar) => { void changeAvatar(avatar); }} />
        <AppText variant="heading" style={styles.centered}>{profile.name}</AppText>
        <AppText variant="caption" tone="muted" style={styles.centered}>
          {profile.email} · {profile.currency}
          {profile.employmentStatus ? ` · ${profile.employmentStatus}` : ''}
        </AppText>
        {editingName ? (
          <MotionReveal origin style={{ gap: spacing.sm }}>
            <AppInput label="Display name" value={name} onChangeText={setName} maxLength={100} error={nameError} editable={!savingName} />
            <AppButton label="Save name" loading={savingName} onPress={() => { void saveName(); }} />
            <AppButton label="Cancel" variant="text" disabled={savingName} onPress={() => setEditingName(false)} />
          </MotionReveal>
        ) : (
          <AppButton
            label="Edit name"
            variant="secondary"
            compact
            style={{ alignSelf: 'center' }}
            onPress={() => { setName(profile.name); setNameError(''); setNameSaved(false); setEditingName(true); }}
          />
        )}
        {nameSaved && <FeedbackBanner kind="success" message="Display name saved." />}
        {avatarError && <AppText tone="danger" accessibilityLiveRegion="polite">Could not save your avatar. Try again.</AppText>}
        {themeError && <AppText tone="warning" accessibilityLiveRegion="polite">Nemo couldn’t save the theme.</AppText>}
      </AppCard>

      {/* Collapsible Notifications Dropdown Card */}
      <AccordionCard
        icon="bell"
        tint="#7C5CFF"
        title="Notifications"
        subtitle={activeReminders > 0 ? `${activeReminders} active` : 'All muted'}
        open={notifOpen}
        onToggle={() => toggleSection(setNotifOpen)}
      >
        {reminderItems.map((item, index) => (
          <View key={item.key}>
            {index > 0 && <Divider />}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: `${item.tint}22`, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name={item.icon} size={16} color={item.tint} />
              </View>
              <View style={{ flex: 1 }}>
                <MotionToggle
                  label={item.label}
                  checked={prefs[item.key]}
                  disabled={reminderBusy}
                  onChange={(enabled) => { void setPreference(item.key, enabled); }}
                />
              </View>
            </View>
          </View>
        ))}
        {reminderError && <AppText variant="caption" tone="warning" style={styles.centered}>{reminderError}</AppText>}
        <View style={{ alignItems: 'center', paddingTop: 4 }}>
          <AppButton label="Test reminder (5s)" variant="secondary" compact onPress={() => { void triggerTestReminder(); }} />
        </View>
        {!!testNotice && <AppText variant="caption" tone="accent" style={styles.centered} accessibilityLiveRegion="polite">{testNotice}</AppText>}
      </AccordionCard>

      {/* Collapsible Account & Settings Dropdown Card */}
      <AccordionCard
        icon="sliders"
        tint="#3B82F6"
        title="Account & settings"
        subtitle="Financial profile, imported files, history, privacy"
        open={accountOpen}
        onToggle={() => toggleSection(setAccountOpen)}
      >
        <SettingsRow
          icon="dollar-sign"
          label="Update financial profile"
          onPress={openFinancialSheet}
        />
        <Divider />

        {/* Cloud PostgreSQL Sync Status & Manual Sync */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 6 }}>
          <Feather name="cloud" size={18} color={cloudSync.status === 'synced' ? colors.success : colors.accent} />
          <View style={{ flex: 1 }}>
            <AppText variant="label">Cloud sync (PostgreSQL)</AppText>
            <AppText variant="caption" tone="muted">
              {!cloudSyncConfigured
                ? 'Local-first storage active'
                : cloudSync.status === 'syncing'
                  ? 'Syncing workspace…'
                  : cloudSync.status === 'synced'
                    ? 'Synced to cloud'
                    : cloudSync.error ?? 'Ready to sync'}
            </AppText>
          </View>
          {cloudSyncConfigured && session.identity?.uid && (
            <AppButton
              label="Sync"
              variant="secondary"
              compact
              loading={cloudSync.status === 'syncing'}
              onPress={() => { void cloudSync.pushWorkspace(session.identity?.uid); }}
            />
          )}
        </View>

        {remoteAssistantAvailable && (
          <>
            <Divider />
            <View style={{ gap: 2, paddingVertical: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                <Feather name="cpu" size={18} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <MotionToggle
                    label="Gemini Cloud AI"
                    checked={remoteOptIn}
                    onChange={(next) => setRemoteOptIn(next)}
                  />
                </View>
              </View>
              <AppText variant="caption" tone="muted" style={{ paddingLeft: 34 }}>
                {remoteOptIn ? 'Natural grounded replies via Render API' : 'On-device offline assistant only'}
              </AppText>
            </View>
          </>
        )}
        <Divider />

        {/* Dedicated Collapsible Dropdown for Imported CSV/PDF Files */}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: filesOpen }}
          onPress={() => toggleSection(setFilesOpen)}
          style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
        >
          <Feather name="folder" size={18} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <AppText variant="label">Imported statements</AppText>
            <AppText variant="caption" tone="muted">
              {importedFiles.length === 0 ? 'No uploaded files' : `${importedFiles.length} file${importedFiles.length === 1 ? '' : 's'} imported`}
            </AppText>
          </View>
          <Feather name={filesOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </Pressable>

        {filesOpen && (
          <MotionReveal origin style={{ gap: spacing.sm, paddingBottom: spacing.xs }}>
            {importedFiles.length === 0 ? (
              <AppText variant="caption" tone="muted" style={styles.centered}>
                Upload a CSV or PDF bank statement in Budget to manage it here.
              </AppText>
            ) : (
              importedFiles.map((f) => {
                const isPdf = f.name.toLowerCase().endsWith('.pdf');
                const confirming = removingFile === f.name;
                return (
                  <View key={f.name} style={{ gap: spacing.xs }}>
                    <View style={{
                      flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
                      paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
                      borderRadius: radius.card, backgroundColor: colors.surfaceMuted,
                      borderWidth: 1, borderColor: colors.border,
                    }}>
                      <Feather name={isPdf ? 'file' : 'file-text'} size={16} color={colors.accent} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <AppText variant="label" numberOfLines={1}>{f.name}</AppText>
                        <AppText variant="caption" tone="muted">{f.count} imported transaction{f.count === 1 ? '' : 's'}</AppText>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove imported data from ${f.name}`}
                        disabled={txBusy}
                        onPress={() => setRemovingFile(confirming ? undefined : f.name)}
                        style={{ width: 38, height: 38, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' }}
                      >
                        <Feather name="trash-2" size={17} color={colors.danger} />
                      </Pressable>
                    </View>
                    {confirming && (
                      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm }}>
                        <HoldConfirm
                          label="Remove file data"
                          loading={txBusy}
                          onConfirm={() => {
                            void removeBySourceFile(f.name).then((removedCount) => {
                              setRemovingFile(undefined);
                              if (removedCount > 0) {
                                setFileNotice(`Removed ${removedCount} transaction${removedCount === 1 ? '' : 's'} from ${f.name}.`);
                              }
                            });
                          }}
                        />
                        <AppButton label="Cancel" variant="text" compact onPress={() => setRemovingFile(undefined)} />
                      </View>
                    )}
                  </View>
                );
              })
            )}
            {!!fileNotice && <FeedbackBanner kind="success" message={fileNotice} />}
          </MotionReveal>
        )}

        <Divider />
        <SettingsRow
          icon="message-circle"
          label="Conversation history"
          onPress={() => router.navigate('/assistant')}
        />
        <Divider />
        <SettingsRow
          icon="trash-2"
          label="Clear conversation history"
          onPress={() => { setChatNotice(''); setClearChatOpen(true); }}
        />
        <Divider />
        <SettingsRow
          icon="shield"
          label="Privacy & local-first data"
          onPress={() => setPrivacyOpen(true)}
        />
        {!!chatNotice && <FeedbackBanner kind="success" message={chatNotice} />}
      </AccordionCard>

      <View style={[styles.logoutWrap, { borderRadius: radius.card, gap: spacing.sm }]}>
        <HoldConfirm
          label="Log out"
          disabled={savingName || savingAvatar || savingTheme || session.busy}
          onConfirm={() => {
            void session.setSignedIn(false).then((ok) => { if (ok) router.replace('/login'); });
          }}
        />
        {session.error && <AppText tone="danger">{session.error}</AppText>}
      </View>

      <AppText variant="caption" tone="muted" style={styles.centered}>
        {version ? `Nemo Personal Finance v${version} · Local-first companion` : 'Nemo Personal Finance'}
      </AppText>

      {/* Update Financial Profile Sheet */}
      <MotionSheet visible={finSheetOpen} onClose={() => setFinSheetOpen(false)} label="Update financial profile">
        <AppText variant="heading" style={styles.centered}>Update financial profile</AppText>
        <ChoiceField label="Pay frequency" value={finFreq} choices={frequencyChoices} onChange={setFinFreq} />
        <AmountInput label={`${finFreq} take-home income`} currency={profile.currency} value={finIncome} onChangeText={setFinIncome} />
        <AmountInput label="Fixed monthly expenses" currency={profile.currency} value={finFixed} onChangeText={setFinFixed} />
        <AmountInput label="Variable monthly expenses" currency={profile.currency} value={finVar} onChangeText={setFinVar} />
        <AmountInput label="Current savings" currency={profile.currency} value={finCurrSave} onChangeText={setFinCurrSave} />
        <AmountInput label="Planned monthly savings" currency={profile.currency} value={finPlanSave} onChangeText={setFinPlanSave} />
        <AmountInput label="Existing total debt (optional)" currency={profile.currency} value={finExistingDebt} onChangeText={setFinExistingDebt} />
        <AmountInput label="Monthly debt / EMI (optional)" currency={profile.currency} value={finDebt} onChangeText={setFinDebt} />
        <ChoiceField label="Main focus (optional)" value={finChallenge} choices={challengeChoices} onChange={setFinChallenge} />
        {!!finError && <FeedbackBanner kind="error" message={finError} />}
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs }}>
          <AppButton label="Save financial profile" loading={finSaving} onPress={() => { void saveFinancialSheet(); }} />
          <AppButton label="Cancel" variant="text" compact disabled={finSaving} onPress={() => setFinSheetOpen(false)} />
        </View>
      </MotionSheet>

      <MotionSheet visible={clearChatOpen} onClose={() => setClearChatOpen(false)} label="Clear conversation history">
        <AppText variant="heading" style={styles.centered}>Clear conversation history?</AppText>
        <AppText tone="muted" style={styles.centered}>
          This removes all saved Ask Nemo conversations on this device. Your profile, budgets, and goals stay untouched.
        </AppText>
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs }}>
          <HoldConfirm
            label="Clear all chats"
            loading={clearingChat}
            onConfirm={() => {
              setClearingChat(true);
              void clearAllConversations().then((ok) => {
                setClearingChat(false);
                setClearChatOpen(false);
                if (ok) setChatNotice('All conversation history cleared.');
              });
            }}
          />
          <AppButton label="Cancel" variant="text" compact disabled={clearingChat} onPress={() => setClearChatOpen(false)} />
        </View>
      </MotionSheet>

      <MotionSheet visible={privacyOpen} onClose={() => setPrivacyOpen(false)} label="Privacy and data">
        <AppText variant="heading">Privacy & data</AppText>
        <AppText tone="muted">
          Your financial profile, transactions, budgets, goals, and conversation history are stored locally on this device and strictly isolated per account.
        </AppText>
        <AppText tone="muted">
          Optional online mode in Ask Nemo only sends recognized general finance keywords to Gemini to classify your question—never your names, balances, or transaction records.
        </AppText>
        <AppButton label="Got it" onPress={() => setPrivacyOpen(false)} />
      </MotionSheet>
    </Screen>
  );
}

function AccordionCard({
  icon,
  tint,
  title,
  subtitle,
  open,
  onToggle,
  children,
}: {
  icon: React.ComponentProps<typeof Feather>['name'];
  tint: string;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { theme: { colors, spacing } } = useTheme();
  const rot = useMotionValue(open ? 1 : 0, 220);

  return (
    <AppCard>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}, ${open ? 'collapse' : 'expand'}`}
        onPress={onToggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 }}
      >
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: `${tint}22`, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name={icon} size={18} color={tint} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <AppText variant="heading" style={{ fontSize: 17, lineHeight: 22 }}>{title}</AppText>
          <AppText variant="caption" tone="muted">{subtitle}</AppText>
        </View>
        <Animated.View style={{
          transform: [{ rotate: rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }],
        }}>
          <Feather name="chevron-down" size={20} color={colors.textMuted} />
        </Animated.View>
      </Pressable>

      {open && (
        <MotionReveal origin style={{ gap: spacing.sm, paddingTop: spacing.xs }}>
          <Divider />
          {children}
        </MotionReveal>
      )}
    </AppCard>
  );
}

function ThemeSunMoonToggle({ mode, disabled, onToggle }: {
  mode: ThemeMode; disabled: boolean; onToggle: (next: ThemeMode, origin: { x: number; y: number }) => void;
}) {
  const { theme: { colors, radius } } = useTheme();
  const squash = useMotionValue(mode === 'dark' ? 1 : 0, 200);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={`Switch to ${mode === 'dark' ? 'light' : 'dark'} theme`}
      accessibilityState={{ checked: mode === 'dark', disabled }}
      disabled={disabled}
      onPress={(event) => onToggle(mode === 'dark' ? 'light' : 'dark', {
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
      })}
      style={{
        width: 44,
        height: 44,
        borderRadius: radius.full,
        backgroundColor: colors.surfaceMuted,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Animated.View style={{
        transform: [
          { scale: squash.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.78, 1] }) },
          { rotate: squash.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) },
        ],
      }}>
        <Feather name={mode === 'dark' ? 'moon' : 'sun'} size={19} color={colors.accent} />
      </Animated.View>
    </Pressable>
  );
}

function SettingsRow({ icon, label, onPress }: {
  icon: React.ComponentProps<typeof Feather>['name']; label: string; onPress: () => void;
}) {
  const { theme: { colors, spacing } } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
    >
      <Feather name={icon} size={18} color={colors.accent} />
      <AppText variant="label" style={{ flex: 1 }}>{label}</AppText>
      <Feather name="chevron-right" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  centered: { textAlign: 'center' },
  logoutWrap: { alignItems: 'center', paddingTop: 4 },
});
