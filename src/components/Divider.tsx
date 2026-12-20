import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

export function Divider() {
  const { theme } = useTheme();

  return <View accessible={false} style={[styles.line, { backgroundColor: theme.colors.border }]} />;
}

const styles = StyleSheet.create({
  line: { height: StyleSheet.hairlineWidth },
});
