import { useCallback, useEffect, useRef, useState } from 'react';
import { NativeEventEmitter, NativeModules, PermissionsAndroid, Platform } from 'react-native';

export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error';

type NativeVoiceModule = {
  isAvailable: () => Promise<{ stt: boolean; tts: boolean }>;
  startListening: (locale: string | null) => Promise<boolean>;
  stopListening: () => void;
  cancelListening: () => void;
  speak: (text: string) => Promise<boolean>;
  stopSpeaking: () => void;
  addListener: (eventName: string) => void;
  removeListeners: (count: number) => void;
};

const nativeVoice: NativeVoiceModule | undefined =
  Platform.OS === 'android' ? (NativeModules.NemoVoice as NativeVoiceModule | undefined) : undefined;

const emitter = nativeVoice ? new NativeEventEmitter(nativeVoice) : undefined;

async function ensureMicPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    if (already) return true;
    const status = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
      title: 'Microphone access',
      message: 'Nemo uses the microphone to let you talk through your finances naturally.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    return status === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export function useNemoVoice(options?: {
  onFinalResult?: (text: string) => void;
  onSpeakDone?: () => void;
  locale?: string;
  continuous?: boolean;
  enabled?: boolean;
}) {
  const [state, setState] = useState<VoiceState>('idle');
  const [rms, setRms] = useState(0);
  const [partialText, setPartialText] = useState('');
  const [error, setError] = useState<string>();
  const [available, setAvailable] = useState<{ stt: boolean; tts: boolean }>({
    stt: Boolean(nativeVoice),
    tts: Boolean(nativeVoice),
  });
  const onFinalRef = useRef(options?.onFinalResult);
  const onSpeakDoneRef = useRef(options?.onSpeakDone);
  const continuousRef = useRef(Boolean(options?.continuous));
  const enabledRef = useRef(options?.enabled ?? true);
  const localeRef = useRef(options?.locale);
  const userStoppedRef = useRef(false);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    onFinalRef.current = options?.onFinalResult;
    onSpeakDoneRef.current = options?.onSpeakDone;
    continuousRef.current = Boolean(options?.continuous);
    enabledRef.current = options?.enabled ?? true;
    localeRef.current = options?.locale;
    if (!enabledRef.current) {
      clearTimeout(retryTimerRef.current);
    }
  }, [options?.onFinalResult, options?.onSpeakDone, options?.continuous, options?.enabled, options?.locale]);

  useEffect(() => {
    let mounted = true;
    if (!nativeVoice || !emitter) {
      return () => {
        mounted = false;
      };
    }
    void nativeVoice.isAvailable().then((result) => {
      if (mounted && result) setAvailable(result);
    }).catch(() => {});

    const subs = [
      emitter.addListener('nemoVoiceState', (raw: unknown) => {
        if (!mounted || !enabledRef.current || typeof raw !== 'string') return;
        const next = raw as VoiceState;
        setState(next);
        if (next === 'listening') setError(undefined);
        if (next !== 'listening') setRms(0);
      }),
      emitter.addListener('nemoVoiceRms', (raw: unknown) => {
        if (mounted && enabledRef.current && typeof raw === 'number' && Number.isFinite(raw)) {
          setRms(Math.max(0, Math.min(1, raw)));
        }
      }),
      emitter.addListener('nemoVoicePartial', (raw: unknown) => {
        if (mounted && enabledRef.current) setPartialText(typeof raw === 'string' ? raw : '');
      }),
      emitter.addListener('nemoVoiceResult', (raw: unknown) => {
        if (!mounted || !enabledRef.current) return;
        retryCountRef.current = 0;
        const clean = typeof raw === 'string' ? raw.trim() : '';
        setPartialText(clean);
        if (clean) onFinalRef.current?.(clean);
      }),
      emitter.addListener('nemoVoiceSpeakDone', () => {
        if (mounted && enabledRef.current) onSpeakDoneRef.current?.();
      }),
      emitter.addListener('nemoVoiceError', (raw: unknown) => {
        if (!mounted || !enabledRef.current) return;
        const payload = raw as { code?: number; message?: string } | null | undefined;
        const code = payload?.code ?? -1;
        // Gracefully auto-resume on timeout (6), no-match (7), transient client (5), or busy (8)
        const recoverable = code === 6 || code === 7 || code === 5 || code === 8;
        if (recoverable && continuousRef.current && !userStoppedRef.current && retryCountRef.current < 10) {
          retryCountRef.current += 1;
          setError(undefined);
          setState('listening');
          clearTimeout(retryTimerRef.current);
          const delayMs = code === 5 || code === 8 ? 520 : 380;
          retryTimerRef.current = setTimeout(() => {
            if (mounted && enabledRef.current && continuousRef.current && !userStoppedRef.current) {
              void nativeVoice.startListening(localeRef.current ?? null);
            }
          }, delayMs);
          return;
        }
        setError(payload?.message || 'Could not understand speech. Tap to try again.');
      }),
    ];

    return () => {
      mounted = false;
      clearTimeout(retryTimerRef.current);
      subs.forEach((sub) => sub.remove());
      nativeVoice.cancelListening();
      nativeVoice.stopSpeaking();
    };
  }, []);

  const startListening = useCallback(async () => {
    clearTimeout(retryTimerRef.current);
    userStoppedRef.current = false;
    retryCountRef.current = 0;
    setError(undefined);
    setPartialText('');
    if (!nativeVoice) {
      setError('Voice mode requires the Android build.');
      setState('error');
      return false;
    }
    const granted = await ensureMicPermission();
    if (!granted) {
      setError('Microphone permission is required for voice mode.');
      setState('error');
      return false;
    }
    return nativeVoice.startListening(options?.locale ?? null);
  }, [options?.locale]);

  const stopListening = useCallback(() => {
    clearTimeout(retryTimerRef.current);
    userStoppedRef.current = true;
    nativeVoice?.stopListening();
  }, []);

  const cancel = useCallback(() => {
    clearTimeout(retryTimerRef.current);
    userStoppedRef.current = true;
    retryCountRef.current = 0;
    nativeVoice?.cancelListening();
    nativeVoice?.stopSpeaking();
    setRms(0);
    setPartialText('');
    setError(undefined);
    setState('idle');
  }, []);

  const speak = useCallback(async (text: string) => {
    if (!nativeVoice || !text.trim()) return false;
    setError(undefined);
    return nativeVoice.speak(text);
  }, []);

  const stopSpeaking = useCallback(() => {
    nativeVoice?.stopSpeaking();
  }, []);

  const clearError = useCallback(() => {
    setError(undefined);
    if (state === 'error') setState('idle');
  }, [state]);

  return {
    state,
    rms,
    partialText,
    error,
    available,
    startListening,
    stopListening,
    cancel,
    speak,
    stopSpeaking,
    clearError,
  };
}
