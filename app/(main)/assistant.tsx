import { Feather } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';

import { AppButton, AppText, Divider, Screen } from '@/components';
import { FeedbackBanner, HoldConfirm, MotionSheet, TypingDots } from '@/components/InteractionFeedback';
import { NemoMascot } from '@/components/NemoMascot';
import { VoiceDotButton } from '@/components/VoiceOrb';
import { VoiceSessionOverlay } from '@/components/VoiceSessionOverlay';
import { MotionPressable, MotionReveal } from '@/motion';
import { useFloatingNavigation } from '@/navigation/FloatingNavigationContext';
import { maxQuestionLength, remoteAssistantAvailable, type ChatMessage } from '@/services/ai';
import { useNemoVoice } from '@/services/voice/voiceService';
import { useAssistantStore, type ConversationThread } from '@/store/assistantStore';
import { useLocalSession } from '@/store/localSessionStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { currentProfileScope } from '@/store/profileScope';
import { useTheme } from '@/theme';

const suggestions = [
  'My financial summary',
  'Where am I overspending?',
  'How much am I spending on subscriptions?',
  'How is my main goal progressing?',
];

export default function AssistantScreen() {
  const { theme: { colors, radius, spacing, typography } } = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const followLatest = useRef(true);
  const {
    scope, activeId, conversations, messages, pendingMessage, hydrated, isLoading, error, corrupt,
    hydrate, sendMessage, retryLastMessage, discardPending, cancelRequest,
    newConversation, selectConversation, deleteConversation, clearConversation,
    remoteOptIn, setRemoteOptIn,
  } = useAssistantStore();
  const uid = useLocalSession(state => state.identity?.uid);
  const snapshot = useOnboardingStore(state => state.snapshot);
  const activeScope = currentProfileScope();
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showOnlineSheet, setShowOnlineSheet] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [cleared, setCleared] = useState(false);
  const [lastVoiceReply, setLastVoiceReply] = useState<string>();
  const { onScroll } = useFloatingNavigation('assistant');
  const scoped = Boolean(activeScope && scope === activeScope);
  const canSend = scoped && hydrated && !corrupt && !isLoading && !pendingMessage && !confirmClear;

  useEffect(() => {
    void hydrate();
    return () => cancelRequest();
  }, [hydrate, cancelRequest, activeScope, uid, snapshot?.email]);

  const send = useCallback(async (text: string, fromVoice = false) => {
    const clean = text.trim();
    if (!canSend || !clean) return false;
    followLatest.current = true;
    setCleared(false);
    const ok = await sendMessage(clean);
    if (ok) {
      setDraft('');
      if (fromVoice) {
        const latest = useAssistantStore.getState().messages.at(-1);
        if (latest?.role === 'assistant') {
          setLastVoiceReply(latest.content);
        }
      }
    }
    return ok;
  }, [canSend, sendMessage]);

  const voice = useNemoVoice({
    enabled: voiceOpen,
    continuous: voiceOpen,
    onSpeakDone: () => {
      if (voiceOpen && autoSpeak) void voice.startListening();
    },
    onFinalResult: (spoken) => {
      if (!voiceOpen) return;
      void send(spoken, true).then((ok) => {
        if (ok && autoSpeak) {
          const reply = useAssistantStore.getState().messages.at(-1)?.content;
          if (reply) void voice.speak(reply);
        }
      });
    },
  });

  function openVoiceMode() {
    Keyboard.dismiss();
    setLastVoiceReply(undefined);
    setVoiceOpen(true);
    void voice.startListening();
  }

  function closeVoiceMode() {
    voice.cancel();
    setVoiceOpen(false);
  }

  function handleOrbPress() {
    if (voice.state === 'listening') {
      voice.stopListening();
    } else if (voice.state === 'speaking') {
      voice.stopSpeaking();
      void voice.startListening();
    } else {
      void voice.startListening();
    }
  }

  const inConversation = messages.length > 0 || Boolean(pendingMessage);
  const scrollToLatest = () => {
    if (inConversation && followLatest.current) {
      scroll.current?.scrollToEnd({ animated: false });
    }
  };

  function trackConversationScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    onScroll?.(event);
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    followLatest.current = contentSize.height - layoutMeasurement.height - contentOffset.y <= 48;
  }

  const mascotState =
    error ? 'error' :
    isLoading || !hydrated ? 'thinking' :
    cleared && !inConversation ? 'success' :
    messages.at(-1)?.mode === 'fallback' ? 'offline' :
    inConversation ? 'helpful' :
    'welcome';

  return (
    <Screen navigationTab="assistant" keyboardAvoiding contentStyle={[styles.screen, { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm }]}>
      <View style={styles.topBar}>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Conversation history"
          onPress={() => { Keyboard.dismiss(); setHistoryOpen(true); }}
          style={[styles.iconBtn, { backgroundColor: colors.surfaceMuted, borderRadius: radius.full }]}
        >
          <Feather name="clock" size={19} color={colors.text} />
        </MotionPressable>

        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Ask Nemo connection mode"
          onPress={() => {
            if (!remoteAssistantAvailable) return;
            Keyboard.dismiss();
            setShowOnlineSheet(true);
          }}
          style={[styles.titlePill, { borderRadius: radius.full, backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
        >
          <View style={[styles.statusDot, { backgroundColor: remoteOptIn && remoteAssistantAvailable ? colors.accent : colors.textMuted }]} />
          <AppText variant="label">Nemo</AppText>
          <AppText variant="caption" tone="muted">
            {remoteOptIn && remoteAssistantAvailable ? 'Online' : 'Offline'}
          </AppText>
        </MotionPressable>

        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel="Start new conversation"
          disabled={isLoading}
          onPress={() => {
            Keyboard.dismiss();
            newConversation();
            setDraft('');
            setCleared(false);
            setConfirmClear(false);
          }}
          style={[styles.iconBtn, { backgroundColor: colors.surfaceMuted, borderRadius: radius.full, opacity: isLoading ? 0.5 : 1 }]}
        >
          <Feather name="edit" size={18} color={colors.text} />
        </MotionPressable>
      </View>

      {confirmClear && (
        <View style={[styles.inlineBanner, { backgroundColor: colors.surfaceMuted, borderRadius: radius.card, padding: spacing.md, gap: spacing.xs }]}>
          <AppText variant="label">Clear this conversation?</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppButton label="Cancel" variant="text" disabled={isLoading} onPress={() => setConfirmClear(false)} />
            <HoldConfirm label="Clear chat" loading={isLoading} onConfirm={async () => {
              if (await clearConversation()) {
                setDraft('');
                setConfirmClear(false);
                setCleared(true);
              }
            }} />
          </View>
        </View>
      )}

      <ScrollView
        ref={scroll}
        style={styles.conversation}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          { gap: spacing.md, paddingVertical: spacing.sm },
          !inConversation && styles.emptyScrollContent,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
        onScroll={trackConversationScroll}
        scrollEventThrottle={32}
        onContentSizeChange={scrollToLatest}
        onLayout={scrollToLatest}
      >
        {(!scoped || !hydrated) && (
          <View style={styles.center}>
            <NemoMascot state={error ? 'error' : 'thinking'} size={84} />
            <AppText accessibilityLiveRegion="polite" style={styles.centerText}>
              {error ?? 'Opening your conversation…'}
            </AppText>
            {error && <AppButton label="Try again" onPress={() => { void hydrate(); }} />}
          </View>
        )}

        {scoped && hydrated && !inConversation && (
          <View style={[styles.emptyState, { gap: spacing.lg }]}>
            <NemoMascot state={mascotState} size={148} />
            <View style={{ alignItems: 'center', gap: 4 }}>
              <AppText variant="title" style={styles.centerText}>How can I help?</AppText>
              <AppText variant="caption" tone="muted" style={styles.centerText}>
                Ask or tap the voice orb to talk about your money.
              </AppText>
            </View>
            <View style={[styles.chipWrap, { gap: spacing.sm }]}>
              {suggestions.map((prompt, index) => (
                <MotionReveal key={prompt} delay={index * 45}>
                  <MotionPressable
                    accessibilityRole="button"
                    disabled={!canSend}
                    onPress={() => { void send(prompt); }}
                    style={{
                      minHeight: 40,
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.xs,
                      borderRadius: radius.full,
                      borderWidth: 1,
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                      justifyContent: 'center',
                    }}
                  >
                    <AppText variant="caption" tone="default">{prompt}</AppText>
                  </MotionPressable>
                </MotionReveal>
              ))}
            </View>
          </View>
        )}

        {scoped && messages.map((message) => (
          <ChatTurn key={message.id} message={message} />
        ))}

        {scoped && pendingMessage && <ChatTurn message={pendingMessage} />}

        {scoped && pendingMessage && isLoading && (
          <View style={[styles.working, { gap: spacing.sm }]}>
            <TypingDots />
            <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">Checking your numbers…</AppText>
            <AppButton label="Cancel" variant="text" onPress={cancelRequest} />
          </View>
        )}

        {cleared && !inConversation && <FeedbackBanner kind="success" message="Conversation cleared." />}

        {scoped && hydrated && error && (
          <View style={{ gap: spacing.sm }}>
            <AppText tone="warning" accessibilityLiveRegion="polite">{error}</AppText>
            {pendingMessage && !isLoading && !confirmClear && (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <AppButton label="Retry" variant="secondary" onPress={async () => {
                  followLatest.current = true;
                  if (await retryLastMessage()) setDraft('');
                }} />
                <AppButton label="Dismiss" variant="text" onPress={discardPending} />
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Sticky Pill Chat Composer with Gemini/Codex-style Voice Dot */}
      <View style={[styles.composerBar, {
        borderRadius: radius.full,
        borderColor: colors.controlBorder,
        backgroundColor: colors.surface,
        paddingLeft: spacing.md,
        paddingRight: 6,
      }]}>
        <TextInput
          ref={inputRef}
          value={draft}
          onChangeText={setDraft}
          placeholder="Message Nemo…"
          placeholderTextColor={colors.textMuted}
          maxLength={maxQuestionLength}
          editable={canSend}
          returnKeyType="send"
          onSubmitEditing={() => { void send(draft); }}
          accessibilityLabel="Message for Nemo"
          style={[styles.composerInput, typography.body, { color: colors.text }]}
        />
        {draft.trim().length > 0 ? (
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Send message to Nemo"
            disabled={!canSend}
            onPress={() => { void send(draft); }}
            style={[styles.sendBtn, { backgroundColor: colors.accent, borderRadius: radius.full, opacity: canSend ? 1 : 0.45 }]}
          >
            <Feather name="arrow-up" size={20} color={colors.onAccent} />
          </MotionPressable>
        ) : (
          <VoiceDotButton
            active={voiceOpen}
            disabled={!canSend}
            size={42}
            onPress={openVoiceMode}
            accessibilityLabel="Talk to Nemo with voice"
          />
        )}
      </View>

      {/* Conversation History Drawer */}
      <MotionSheet visible={historyOpen} onClose={() => setHistoryOpen(false)} label="Conversation history">
        <View style={styles.sheetHeader}>
          <AppText variant="heading">Conversations</AppText>
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Close history"
            onPress={() => setHistoryOpen(false)}
            style={styles.sheetClose}
          >
            <Feather name="x" size={20} color={colors.textMuted} />
          </MotionPressable>
        </View>
        <AppButton
          label="New conversation"
          leading={<Feather name="plus" size={16} color={colors.onCta} />}
          onPress={() => {
            newConversation();
            setDraft('');
            setCleared(false);
            setHistoryOpen(false);
          }}
        />
        {conversations.length === 0 ? (
          <AppText tone="muted" style={{ paddingVertical: spacing.md }}>
            Your past conversations with Nemo will appear here.
          </AppText>
        ) : (
          conversations.map((thread, idx) => (
            <View key={thread.id}>
              {idx > 0 && <Divider />}
              <HistoryRow
                thread={thread}
                active={thread.id === activeId}
                onSelect={() => {
                  void selectConversation(thread.id);
                  setHistoryOpen(false);
                }}
                onDelete={() => { void deleteConversation(thread.id); }}
              />
            </View>
          ))
        )}
      </MotionSheet>

      {/* Online Intent Classification Sheet */}
      <MotionSheet visible={showOnlineSheet} onClose={() => setShowOnlineSheet(false)} label="Online mode">
        <AppText variant="heading">{remoteOptIn ? 'Online mode is active' : 'Enable online intent mode?'}</AppText>
        <AppText tone="muted">
          When enabled, Nemo sends only recognized general finance keywords to Gemini to classify your question.
          Names, numbers, transactions, and history stay on this device.
        </AppText>
        <AppButton
          label={remoteOptIn ? 'Switch to offline only' : 'Enable for this session'}
          onPress={() => {
            setRemoteOptIn(!remoteOptIn);
            setShowOnlineSheet(false);
          }}
        />
        <AppButton label="Close" variant="text" onPress={() => setShowOnlineSheet(false)} />
      </MotionSheet>

      {/* Gemini/Codex Live Voice Overlay */}
      <VoiceSessionOverlay
        visible={voiceOpen}
        state={isLoading ? 'processing' : voice.state}
        rms={voice.rms}
        partialText={voice.partialText}
        replyText={lastVoiceReply}
        error={voice.error}
        autoSpeak={autoSpeak}
        onToggleAutoSpeak={() => setAutoSpeak(!autoSpeak)}
        onOrbPress={handleOrbPress}
        onClose={closeVoiceMode}
      />
    </Screen>
  );
}

function HistoryRow({ thread, active, onSelect, onDelete }: {
  thread: ConversationThread; active: boolean; onSelect: () => void; onDelete: () => void;
}) {
  const { theme: { colors, spacing } } = useTheme();
  const dateLabel = new Date(thread.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    <View style={[styles.historyRow, { paddingVertical: spacing.xs, gap: spacing.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={onSelect}
        style={{ flex: 1, minHeight: 48, justifyContent: 'center', gap: 2 }}
      >
        <AppText variant="label" tone={active ? 'accent' : 'default'} numberOfLines={1}>
          {thread.title}
        </AppText>
        <AppText variant="caption" tone="muted">
          {thread.messages.length} messages · {dateLabel}
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete conversation ${thread.title}`}
        onPress={onDelete}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Feather name="trash-2" size={17} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

function ChatTurn({ message }: { message: ChatMessage }) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const user = message.role === 'user';
  const time = new Date(message.createdAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

  return (
    <MotionReveal origin={!user}>
      <View
        accessible
        accessibilityLabel={`${user ? 'You' : 'Nemo'}: ${message.content}`}
        accessibilityLiveRegion={user ? 'none' : 'polite'}
        style={[
          user ? styles.userBubble : styles.assistantBubble,
          {
            gap: 4,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm + 2,
            borderRadius: radius.card,
            backgroundColor: user ? colors.accent : colors.surface,
            borderWidth: user ? 0 : 1,
            borderColor: colors.border,
          },
        ]}
      >
        {!user && (
          <View style={styles.assistantMeta}>
            <NemoMascot state={message.mode === 'fallback' ? 'offline' : 'helpful'} size={24} animated={false} />
            <AppText variant="caption" tone="accent">Nemo</AppText>
            {message.mode && (
              <AppText variant="caption" tone="muted">
                · {message.mode === 'online' ? 'Online' : message.mode === 'fallback' ? 'Fallback' : 'Offline'}
              </AppText>
            )}
          </View>
        )}
        <AppText tone={user ? 'onAccent' : 'default'}>{message.content}</AppText>
        <AppText variant="caption" tone={user ? 'onAccent' : 'muted'} style={{ opacity: 0.72, alignSelf: 'flex-end', fontSize: 10 }}>
          {time}
        </AppText>
      </View>
    </MotionReveal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titlePill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 14, borderWidth: 1 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  inlineBanner: {},
  conversation: { flex: 1 },
  emptyScrollContent: { flexGrow: 1, justifyContent: 'center' },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 32 },
  centerText: { textAlign: 'center' },
  working: { flexDirection: 'row', alignItems: 'center' },
  composerBar: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderWidth: 1, gap: 6 },
  composerInput: { flex: 1, minHeight: 44, paddingVertical: 8 },
  sendBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  historyRow: { flexDirection: 'row', alignItems: 'center' },
  assistantMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  userBubble: { alignSelf: 'flex-end', maxWidth: '84%' },
  assistantBubble: { alignSelf: 'flex-start', maxWidth: '90%' },
});
