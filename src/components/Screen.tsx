import { useEffect, useState, type PropsWithChildren } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, RefreshControl, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useFloatingNavigation } from '@/navigation/FloatingNavigationContext';
import type { MainTabName } from '@/navigation/mainTabs';
import { useTheme } from '@/theme';
import { KeyboardAwareScroll } from './KeyboardAwareScroll';

type ScreenProps = PropsWithChildren<{
  scroll?: boolean;
  keyboardAvoiding?: boolean;
  edges?: readonly Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  navigationTab?: MainTabName;
  refreshing?: boolean;
  onRefresh?: () => void;
}>;

export function Screen({
  children,
  scroll = false,
  keyboardAvoiding = false,
  edges,
  contentStyle,
  navigationTab,
  refreshing = false,
  onRefresh,
}: ScreenProps) {
  const { theme } = useTheme();
  const { bottomClearance, onScroll } = useFloatingNavigation(navigationTab);
  const [androidKeyboardHeight, setAndroidKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!keyboardAvoiding || scroll || Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (event) => {
      setAndroidKeyboardHeight(Math.max(0, Math.round(event.endCoordinates?.height ?? 0)));
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setAndroidKeyboardHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [keyboardAvoiding, scroll]);

  const content: StyleProp<ViewStyle>[] = [styles.content, { padding: theme.spacing.xl }, contentStyle];
  if (bottomClearance) {
    const merged = StyleSheet.flatten(content);
    const paddingBottom = merged?.paddingBottom ?? merged?.paddingVertical ?? merged?.padding;
    const basePad = typeof paddingBottom === 'number' ? paddingBottom : theme.spacing.xl;
    const clearance = !scroll && androidKeyboardHeight > 0
      ? androidKeyboardHeight + theme.spacing.sm
      : bottomClearance + 58 + basePad;
    content.push({ paddingBottom: clearance });
  } else if (!scroll && androidKeyboardHeight > 0) {
    content.push({ paddingBottom: androidKeyboardHeight + theme.spacing.md });
  }

  const body = scroll ? (
    <KeyboardAwareScroll
      contentContainerStyle={content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="none"
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      onScroll={onScroll}
      refreshControl={onRefresh ? (
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={theme.colors.accent}
          colors={[theme.colors.accent]}
        />
      ) : undefined}
      scrollEventThrottle={32}
    >
      {children}
    </KeyboardAwareScroll>
  ) : (
    <View style={content}>{children}</View>
  );

  return (
    <SafeAreaView edges={edges} style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      {keyboardAvoiding ? (
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {body}
        </KeyboardAvoidingView>
      ) : body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1 },
});
