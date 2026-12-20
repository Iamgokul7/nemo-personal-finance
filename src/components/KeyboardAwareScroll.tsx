import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput } from 'react-native';

type TextInputRef = ComponentRef<typeof TextInput>;
type ScrollViewRef = ComponentRef<typeof ScrollView>;

const FocusReveal = createContext<(input: TextInputRef | null) => void>(() => {});
export const useFocusReveal = () => useContext(FocusReveal);

/**
 * Android 15 edge-to-edge keyboard-aware ScrollView.
 * Dynamically adds keyboard height padding, smoothly scrolls focused inputs above the IME,
 * keeps the keyboard open while scrolling, and hides distracting side scrollbars globally.
 */
export function KeyboardAwareScroll({ children, onScroll, onLayout, contentContainerStyle, ...props }: ComponentProps<typeof ScrollView>) {
  const scroll = useRef<ScrollViewRef>(null);
  const focused = useRef<TextInputRef | null>(null);
  const offset = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = useRef(true);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const reveal = useCallback((explicitKbHeight?: number) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const input = focused.current;
      if (!live.current || !input?.isFocused()) return;
      scroll.current?.measureInWindow((_x: number, top: number, _width: number, height: number) => {
        input.measureInWindow((_ix: number, y: number, _iw: number, inputHeight: number) => {
          if (!live.current || !input.isFocused()) return;
          const metricTop = Keyboard.metrics()?.screenY;
          const kbHeight = explicitKbHeight ?? keyboardHeight;
          const keyboardTop = metricTop && metricTop > 0
            ? metricTop
            : kbHeight > 0
              ? top + height - kbHeight
              : top + height;
          const safeBottom = Math.min(top + height, keyboardTop) - 44;
          const safeTop = top + 24;
          const delta = y + inputHeight > safeBottom
            ? y + inputHeight - safeBottom
            : y < safeTop
              ? y - safeTop
              : 0;
          if (delta !== 0) {
            scroll.current?.scrollTo({ y: Math.max(0, offset.current + delta), animated: true });
          }
        });
      });
    }, 80);
  }, [keyboardHeight]);

  useEffect(() => {
    live.current = true;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      const height = Math.max(0, Math.round(event.endCoordinates?.height ?? 0));
      setKeyboardHeight(height);
      reveal(height);
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      live.current = false;
      show.remove();
      hide.remove();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [reveal]);

  const flat = StyleSheet.flatten(contentContainerStyle);
  const baseBottom = typeof flat?.paddingBottom === 'number'
    ? flat.paddingBottom
    : typeof flat?.paddingVertical === 'number'
      ? flat.paddingVertical
      : typeof flat?.padding === 'number'
        ? flat.padding
        : 24;

  const dynamicContentStyle = [
    contentContainerStyle,
    keyboardHeight > 0 ? { paddingBottom: baseBottom + keyboardHeight + 48 } : null,
  ];

  return (
    <FocusReveal.Provider value={(input) => { focused.current = input; reveal(); }}>
      <ScrollView
        {...props}
        ref={scroll}
        contentContainerStyle={dynamicContentStyle}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
        onLayout={(event) => { onLayout?.(event); }}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.y;
          onScroll?.(event);
        }}
        scrollEventThrottle={32}
      >
        {children}
      </ScrollView>
    </FocusReveal.Provider>
  );
}
