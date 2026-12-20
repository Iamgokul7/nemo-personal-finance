import { useImperativeHandle, useRef, useState, type ComponentRef, type Ref, type ReactNode } from 'react';
import { Animated, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { useMotionValue, useShake } from '@/motion';
import { useFocusReveal } from './KeyboardAwareScroll';

type AppInputProps = TextInputProps & {
  label: string;
  helperText?: string;
  error?: string;
  inputRef?: Ref<React.ComponentRef<typeof TextInput>>;
  trailing?: ReactNode;
};

export function AppInput({
  label, helperText, error, onFocus, onBlur, style, editable = true, placeholder, value, defaultValue, inputRef, trailing,
  accessibilityLabel = label, accessibilityHint = helperText, accessibilityState, ...props
}: AppInputProps) {
  const { theme } = useTheme();
  const localRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  useImperativeHandle(inputRef, () => localRef.current as ComponentRef<typeof TextInput>, []);
  const revealFocus = useFocusReveal();
  const { colors, radius, spacing, typography } = theme;
  const [focused, setFocused] = useState(false);
  const [uncontrolled, setUncontrolled] = useState(Boolean(defaultValue));
  const floated = focused || Boolean(value ?? (uncontrolled ? 'filled' : ''));
  const float = useMotionValue(floated ? 1 : 0);
  const shake = useShake(error);
  const message = error || helperText;
  let borderColor = focused ? colors.accent : colors.controlBorder;
  if (error) borderColor = colors.danger;

  return (
    <Animated.View style={{ gap: spacing.xs, transform: [{ translateX: shake }] }}>
      <View style={{ paddingTop: spacing.sm }}>
      <View>
      <TextInput
        {...props}
        ref={localRef}
        value={value} defaultValue={defaultValue}
        placeholder={floated ? placeholder : undefined}
        onChangeText={text => { setUncontrolled(Boolean(text)); props.onChangeText?.(text); }}
        editable={editable}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={error || accessibilityHint}
        accessibilityState={{ ...accessibilityState, disabled: !editable }}
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.accent}
        underlineColorAndroid={colors.transparent}
        onFocus={(event) => {
          setFocused(true);
          revealFocus(localRef.current);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[
          styles.input,
          typography.body,
          {
            minHeight: spacing.control,
            paddingHorizontal: spacing.md,
            paddingRight: trailing ? 66 : spacing.md,
            paddingVertical: spacing.sm,
            color: colors.text,
            borderRadius: radius.control,
            backgroundColor: editable ? colors.surface : colors.surfaceMuted,
            borderColor,
          },
          style,
        ]}
      />
      {trailing && <View style={{ position: 'absolute', right: 8, top: 0, bottom: 0, justifyContent: 'center' }}>{trailing}</View>}
      </View>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', top: 0, left: spacing.md, backgroundColor: colors.surface,
          paddingHorizontal: 3, transformOrigin: 'left top',
          transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) },
            { scale: float.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }) }] }}>
        <AppText variant="label" tone={error ? 'danger' : focused ? 'accent' : 'muted'}>{label}</AppText>
      </Animated.View>
      </View>
      {message && (
        <AppText variant="caption" tone={error ? 'danger' : 'muted'} accessibilityLiveRegion={error ? 'polite' : 'none'}>
          {message}
        </AppText>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1 },
});
