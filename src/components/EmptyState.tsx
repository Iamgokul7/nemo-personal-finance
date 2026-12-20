import { StyleSheet } from 'react-native';

import { MotionReveal } from '@/motion';
import { useTheme } from '@/theme';
import { AppButton } from './AppButton';
import type { NemoMascotState } from './NemoMascot';
import { SectionHeader } from './SectionHeader';

type EmptyStateProps = {
  title: string;
  description: string;
  action?: { label: string; onPress: () => void };
  mascotState?: NemoMascotState;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  const { theme } = useTheme();

  return (
    <MotionReveal style={{ gap: theme.spacing.md, paddingVertical: theme.spacing.lg, alignItems: 'center' }}>
      <SectionHeader title={title} subtitle={description} centered />
      {action && (
        <AppButton label={action.label} onPress={action.onPress} variant="secondary" compact style={styles.action} />
      )}
    </MotionReveal>
  );
}

const styles = StyleSheet.create({
  action: { alignSelf: 'center' },
});
