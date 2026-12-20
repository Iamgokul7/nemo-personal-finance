import { Feather } from '@expo/vector-icons';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { AppText, BackArrowButton, Screen } from '@/components';
import { ErrorNotice, HoldConfirm } from '@/components/InteractionFeedback';
import { NemoMascot } from '@/components/NemoMascot';
import { OnboardingProgress } from '@/components/OnboardingProgress';
import { MotionPressable, MotionReveal } from '@/motion';
import { useNemoVoice } from '@/services/voice/voiceService';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';
import { firstInvalidStep, steps, validateStep, type Errors, type Step } from './model';
import { nextVoiceQuestion, parseOnboardingSpeech } from './voiceParser';

export function stepHref(step: Step): `/onboarding/${Step}` {
  return `/onboarding/${step}`;
}

type StepProps = {
  step: Exclude<Step, 'welcome'>;
  title: string;
  description?: string;
  children: (errors: Errors) => ReactNode;
  onComplete?: () => Promise<boolean>;
};

export function OnboardingStep({ step, title, description, children, onComplete }: StepProps) {
  const router = useRouter();
  const [isFocused, setIsFocused] = useState(false);
  const { fromReview } = useLocalSearchParams<{ fromReview?: string }>();
  const { theme: { colors, radius, spacing } } = useTheme();
  const draft = useOnboardingStore((state) => state.draft);
  const update = useOnboardingStore((state) => state.update);
  const visit = useOnboardingStore((state) => state.visit);
  const storageError = useOnboardingStore((state) => state.storageError);

  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completionError, setCompletionError] = useState<string>();
  const [voiceFeedback, setVoiceFeedback] = useState<string>();
  const [voicePaused, setVoicePaused] = useState(false);
  const isVoiceMode = draft.inputMode === 'voice';
  const position = steps.indexOf(step);
  const invalid = firstInvalidStep(draft);
  const redirect = invalid && steps.indexOf(invalid) < position ? invalid : undefined;

  const autoListenRef = useRef(true);
  const mountedRef = useRef(true);
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);

  const advanceRef = useRef<() => Promise<void>>(async () => {});

  const voiceActive = isFocused && isVoiceMode && !voicePaused && !redirect;

  const voice = useNemoVoice({
    enabled: voiceActive,
    continuous: voiceActive,
    onSpeakDone: () => {
      if (mountedRef.current && voiceActive && autoListenRef.current) {
        setTimeout(() => {
          if (mountedRef.current && autoListenRef.current) {
            void voice.startListening();
          }
        }, 220);
      }
    },
    onFinalResult: (spoken) => {
      if (!voiceActive || !autoListenRef.current) return;
      const latestDraft = draftRef.current;
      const result = parseOnboardingSpeech(step, spoken, latestDraft);
      if (Object.keys(result.patch).length > 0) {
        const merged = { ...latestDraft, ...result.patch };
        update(result.patch);
        draftRef.current = merged;
        setVoiceFeedback(result.summary ?? `Heard: "${spoken}"`);
        if (result.confirmed) {
          autoListenRef.current = false;
          void advanceRef.current();
          return;
        }
        const nextQ = nextVoiceQuestion(step, merged);
        autoListenRef.current = true;
        void voice.speak(nextQ.prompt);
      } else if (result.confirmed) {
        setVoiceFeedback(result.summary ?? 'Confirmed!');
        autoListenRef.current = false;
        void advanceRef.current();
      } else {
        setVoiceFeedback(`Heard "${spoken}" — speak again or tap any field below.`);
        if (mountedRef.current && autoListenRef.current) {
          setTimeout(() => {
            if (mountedRef.current && voiceActive && autoListenRef.current) {
              void voice.startListening();
            }
          }, 480);
        }
      }
    },
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      autoListenRef.current = false;
    };
  }, []);

  useFocusEffect(useCallback(() => {
    setIsFocused(true);
    if (redirect) return () => { setIsFocused(false); };
    visit(step);
    autoListenRef.current = true;
    if (isVoiceMode && !voicePaused) {
      const q = nextVoiceQuestion(step, draftRef.current);
      const timer = setTimeout(() => {
        if (mountedRef.current) void voice.speak(q.prompt);
      }, 360);
      return () => {
        setIsFocused(false);
        clearTimeout(timer);
        autoListenRef.current = false;
        voice.cancel();
      };
    }
    return () => {
      setIsFocused(false);
      autoListenRef.current = false;
      voice.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redirect, step, visit, isVoiceMode, voicePaused]));

  const errors = validateStep(step, draft);

  async function advance() {
    if (saving) return;
    autoListenRef.current = false;
    voice.cancel();
    setAttempted(true);
    const liveErrors = validateStep(step, draftRef.current);
    if (Object.values(liveErrors).some(Boolean)) return;
    Keyboard.dismiss();
    if (onComplete) {
      setSaving(true);
      setCompletionError(undefined);
      try {
        const saved = await onComplete();
        if (saved) { router.replace('/home'); }
        else setCompletionError('Could not save your setup. Please try again.');
      } catch {
        setCompletionError('Could not save your setup. Please try again.');
      } finally {
        setSaving(false);
      }
    } else if (fromReview === '1') {
      router.replace('/onboarding/review');
    } else {
      router.push(stepHref(steps[position + 1]));
    }
  }

  useEffect(() => { advanceRef.current = advance; });

  if (redirect) return <Redirect href={stepHref(redirect)} />;

  function back() {
    autoListenRef.current = false;
    voice.cancel();
    Keyboard.dismiss();
    if (fromReview === '1') router.replace('/onboarding/review');
    else router.dismissTo(stepHref(steps[position - 1]));
  }

  function togglePauseVoice() {
    if (voicePaused) {
      setVoicePaused(false);
      autoListenRef.current = true;
      const q = nextVoiceQuestion(step, draftRef.current);
      void voice.speak(q.prompt);
    } else {
      setVoicePaused(true);
      autoListenRef.current = false;
      voice.cancel();
    }
  }

  const mascotState =
    completionError || storageError ? 'error' :
    saving || voice.state === 'processing' ? 'thinking' :
    voice.state === 'listening' ? 'helpful' :
    step === 'savings' || step === 'goal' ? 'savings' :
    step === 'review' ? 'happy' :
    'welcome';

  const currentQuestion = nextVoiceQuestion(step, draft);

  return (
    <Screen scroll keyboardAvoiding contentStyle={[styles.screen, { gap: spacing.lg }]}>
      <View style={styles.topBar}>
        <BackArrowButton onPress={back} disabled={saving} />
        {isVoiceMode && (
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel={voicePaused ? 'Resume voice guide' : 'Pause voice guide'}
            onPress={togglePauseVoice}
            style={[styles.voiceBadge, {
              borderRadius: radius.full,
              borderColor: voicePaused ? colors.border : colors.accent,
              backgroundColor: colors.surfaceMuted,
            }]}
          >
            <Feather name={voicePaused ? 'mic-off' : 'mic'} size={15} color={voicePaused ? colors.textMuted : colors.accent} />
            <AppText variant="caption" tone={voicePaused ? 'muted' : 'accent'}>
              {voicePaused ? 'Paused' : voice.state === 'listening' ? 'Listening' : voice.state === 'speaking' ? 'Speaking' : 'Voice'}
            </AppText>
          </MotionPressable>
        )}
      </View>

      <OnboardingProgress step={step} />

      <MotionReveal origin style={styles.hero}>
        <NemoMascot
          from={step === 'profile' ? 'welcome' : undefined}
          state={mascotState}
          size={isVoiceMode ? 124 : 104}
          rms={voice.rms}
          voiceState={isVoiceMode && !voicePaused ? voice.state : 'idle'}
        />
        <AppText variant="title" style={styles.centered}>{title}</AppText>
        {isVoiceMode ? (
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Tap to speak or retry voice"
            onPress={() => {
              if (voicePaused) {
                togglePauseVoice();
              } else {
                autoListenRef.current = true;
                void voice.startListening();
              }
            }}
            style={[styles.voiceBubble, {
              borderRadius: radius.card,
              backgroundColor: colors.surfaceMuted,
              borderColor: voice.state === 'listening' ? colors.accent : colors.border,
            }]}
          >
            <AppText variant="caption" tone={voice.error ? 'warning' : 'default'} style={styles.centered} accessibilityLiveRegion="polite">
              {voice.error ?? (voice.partialText ? `“${voice.partialText}”` : voiceFeedback ?? currentQuestion.prompt)}
            </AppText>
          </MotionPressable>
        ) : description ? (
          <AppText variant="caption" tone="muted" style={styles.centered}>{description}</AppText>
        ) : null}
      </MotionReveal>

      <MotionReveal key={step} style={{ gap: spacing.md, width: '100%' }}>
        {children(attempted ? errors : {})}
      </MotionReveal>

      <View style={styles.footer}>
        {(storageError || completionError) && (
          <ErrorNotice>{storageError ?? completionError ?? 'Please try again.'}</ErrorNotice>
        )}
        <HoldConfirm
          destructive={false}
          label={onComplete ? 'Complete setup' : 'Continue'}
          onConfirm={() => { void advance(); }}
          loading={saving}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { alignItems: 'center', alignSelf: 'center', width: '100%', maxWidth: 460 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' },
  voiceBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 14, borderWidth: 1 },
  hero: { alignItems: 'center', gap: 10, width: '100%' },
  centered: { textAlign: 'center' },
  voiceBubble: { borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10, maxWidth: '94%' },
  footer: { alignItems: 'center', gap: 10, paddingTop: 6, paddingBottom: 28, width: '100%' },
});
