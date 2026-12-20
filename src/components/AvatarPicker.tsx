import { useEffect, useState } from 'react';
import { BackHandler, LayoutAnimation, Platform, StyleSheet, UIManager, View } from 'react-native';

import { MotionPressable, MotionReveal } from '@/motion';
import { avatarChoices, type NemoAvatar } from '@/onboarding/model';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { NemoMascot } from './NemoMascot';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const labels: Record<NemoAvatar, string> = {
  hero: 'Official Mint',
  success: 'Pearl Mint',
  thinking: 'Midnight',
};

export function AvatarPicker({
  value = 'hero',
  onChange,
  disabled = false,
}: {
  value?: NemoAvatar;
  onChange: (avatar: NemoAvatar) => void;
  disabled?: boolean;
}) {
  const { theme: { colors, radius, spacing } } = useTheme();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setOpen(false);
      return true;
    });
    return () => back.remove();
  }, [open]);

  function toggle() {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((prev) => !prev);
  }

  function select(avatar: NemoAvatar) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    onChange(avatar);
    setOpen(false);
  }

  return (
    <View style={[styles.container, { gap: spacing.sm }]}>
      <NemoMascot state="welcome" variant={value} size={154} />

      <MotionPressable
        accessibilityRole="button"
        accessibilityLabel={`${labels[value]} Nemo finish. Choose avatar`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={{
          paddingHorizontal: 16,
          paddingVertical: 7,
          borderRadius: radius.full,
          backgroundColor: colors.surfaceMuted,
          borderWidth: 1,
          borderColor: open ? colors.accent : colors.border,
        }}
      >
        <AppText variant="caption" tone={open ? 'accent' : 'muted'}>
          {open ? 'Choose finish' : `${labels[value]} · Change`}
        </AppText>
      </MotionPressable>

      {/* Clean non-overlapping 3-column shelf directly beneath the Change pill */}
      {open && (
        <MotionReveal origin style={[styles.shelf, { gap: spacing.sm, paddingTop: spacing.xs }]}>
          {avatarChoices.map((avatar) => {
            const selected = value === avatar;
            return (
              <MotionPressable
                key={avatar}
                accessibilityRole="radio"
                accessibilityLabel={`${labels[avatar]} Nemo finish`}
                accessibilityState={{ checked: selected, disabled }}
                disabled={disabled}
                onPress={() => select(avatar)}
                containerStyle={styles.optionWrap}
                style={[
                  styles.optionCard,
                  {
                    borderRadius: radius.card,
                    borderWidth: selected ? 1.5 : 1,
                    borderColor: selected ? colors.accent : colors.border,
                    backgroundColor: selected ? colors.surfaceMuted : colors.surface,
                  },
                ]}
              >
                <NemoMascot state="welcome" variant={avatar} size={54} animated={false} interactive={false} showShadow={false} />
                <AppText variant="caption" tone={selected ? 'accent' : 'muted'} numberOfLines={1} style={styles.optionLabel}>
                  {labels[avatar]}
                </AppText>
              </MotionPressable>
            );
          })}
        </MotionReveal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', width: '100%' },
  shelf: { flexDirection: 'row', justifyContent: 'center', alignItems: 'stretch', width: '100%' },
  optionWrap: { flex: 1 },
  optionCard: { alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 6 },
  optionLabel: { textAlign: 'center', fontSize: 11 },
});
