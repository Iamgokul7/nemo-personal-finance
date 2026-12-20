import { Feather } from '@expo/vector-icons';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Keyboard, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/motion';
import { useTheme } from '@/theme';
import { brand } from '@/theme/brand';
import { AppButton } from './AppButton';
import { KeyboardAwareScroll } from './KeyboardAwareScroll';

export const DetailContext = createContext<((after?: () => void) => void) | undefined>(undefined);

export function CancelDetail({ fallback, label = 'Cancel', disabled }: {
  fallback: () => void; label?: string; disabled?: boolean;
}) {
  const close = useContext(DetailContext);
  return <AppButton label={label} variant="text" compact disabled={disabled} onPress={() => close ? close() : fallback()} />;
}

export function DetailLink({ label, navigate }: { label: string; navigate: () => void }) {
  const close = useContext(DetailContext);
  const locked = useRef(false);
  return <AppButton label={label} onPress={() => {
    if (locked.current) return;
    locked.current = true;
    close?.(navigate);
  }} />;
}

type Props = {
  label: string; summary: ReactNode; children: ReactNode; active?: boolean;
  onOpen?: () => void; onClose?: () => void; disabled?: boolean; busy?: boolean;
};

/**
 * 100% GPU-accelerated (`useNativeDriver: true`) modal card sheet.
 * Replaces the choppy JS-thread width/height morph with silky 60 FPS spring scale + slide + fade.
 */
export function SharedSurface({ label, summary, children, active, onOpen, onClose, disabled, busy }: Props) {
  const [local, setLocal] = useState(false);
  const open = active ?? local;
  const closing = useRef(false);
  const [progress] = useState(() => new Animated.Value(0));
  const reduce = useReducedMotion();
  const { theme: { colors, radius, spacing } } = useTheme();

  useEffect(() => {
    if (!open) {
      closing.current = false;
      progress.setValue(0);
      return;
    }
    if (reduce) {
      progress.setValue(1);
      return;
    }
    const run = Animated.spring(progress, {
      toValue: 1,
      damping: 24,
      stiffness: 230,
      mass: 0.8,
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [open, reduce, progress]);

  function close(after?: () => void) {
    if (busy || closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    const finish = () => {
      closing.current = false;
      setLocal(false);
      onClose?.();
      after?.();
    };
    if (reduce) {
      finish();
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: 210,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) finish();
    });
  }

  return (
    <>
      <View>
        <Pressable
          accessible={false}
          disabled={disabled || open || busy}
          onPress={() => onOpen ? onOpen() : setLocal(true)}
          style={({ pressed }) => ({ transform: [{ scale: pressed && !reduce ? 0.985 : 1 }] })}
        >
          {summary}
        </Pressable>
        {active === undefined && <AppButton label={label} variant="text" onPress={() => setLocal(true)} />}
      </View>

      {open && (
        <Modal transparent statusBarTranslucent animationType="none" onRequestClose={() => close()}>
          <View style={styles.modalWrap}>
            <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: brand.interaction.backdrop, opacity: progress }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Dismiss details" style={StyleSheet.absoluteFill} onPress={() => close()} />
            </Animated.View>

            <Animated.View
              accessibilityViewIsModal
              style={[
                styles.sheetCard,
                {
                  backgroundColor: colors.surface,
                  borderRadius: radius.card * 1.5,
                  borderColor: colors.border,
                  opacity: progress,
                  transform: [
                    { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [64, 0] }) },
                    { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1] }) },
                  ],
                },
              ]}
            >
              <SafeAreaView edges={['bottom']} style={{ maxHeight: '100%' }}>
                <View style={styles.closeBar}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    disabled={busy}
                    onPress={() => close()}
                    style={[styles.closeBtn, { backgroundColor: colors.surfaceMuted, borderRadius: radius.full }]}
                  >
                    <Feather name="x" size={18} color={colors.textMuted} />
                  </Pressable>
                </View>

                <KeyboardAwareScroll
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.lg }}
                >
                  <DetailContext.Provider value={close}>
                    {summary}
                    <View style={{ gap: spacing.md }}>{children}</View>
                  </DetailContext.Provider>
                </KeyboardAwareScroll>
              </SafeAreaView>
            </Animated.View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  modalWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 32 },
  sheetCard: { maxHeight: '88%', borderWidth: 1, overflow: 'hidden', elevation: 12 },
  closeBar: { alignItems: 'flex-end', paddingTop: 12, paddingHorizontal: 14 },
  closeBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
});
