import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useLocalSession } from '@/store/localSessionStore';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useTheme } from '@/theme';

export default function Index() {
  const { theme: { colors } } = useTheme();
  const completed = useOnboardingStore((state) => state.onboardingCompleted);
  const signedIn = useLocalSession((state) => state.signedIn);
  const ready = useOnboardingStore((state) => state.ready);
  const sessionReady = useLocalSession((state) => state.ready);

  if (!ready || !sessionReady) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color={colors.accent} />
      </View>
    );
  }
  if (!signedIn) return <Redirect href="/login" />;
  return <Redirect href={completed ? '/home' : '/onboarding/welcome'} />;
}
