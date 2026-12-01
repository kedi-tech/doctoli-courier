import '@/global.css';

import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'nativewind';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BrandSplash } from '@/components/brand-splash';
import { SessionProvider, useSession } from '@/hooks/use-session';

// Held until BrandSplash has painted; it releases it.
SplashScreen.preventAutoHideAsync();

/**
 * One place decides where a launch lands: signed out goes to sign-in, signed
 * in goes to the shift. Other routes (a mission) are legitimate destinations.
 */
function useAuthRedirect(loading: boolean) {
  const { session } = useSession();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    const [group] = segments as readonly (string | undefined)[];

    if (!session) {
      if (group !== '(auth)') router.replace('/(auth)/phone');
      return;
    }
    if (group === '(auth)' || group === undefined) router.replace('/(shift)');
  }, [loading, session, segments, router]);
}

function RootNavigator() {
  const { loading, session } = useSession();
  useAuthRedirect(loading);

  // The navigator must be mounted on the first render: expo-router drops any
  // redirect issued before it exists, which is how a signed-out launch used to
  // stay on the shift screen instead of reaching the phone screen. The signed-in
  // routes are guarded instead, so no screen calls the API before the courier
  // is known; the splash covers the restore.
  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!session}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={!!session}>
          <Stack.Screen name="(shift)" />
          <Stack.Screen name="mission/[id]/index" />
          <Stack.Screen name="mission/[id]/pickup" />
          <Stack.Screen name="mission/[id]/reception" />
        </Stack.Protected>
      </Stack>

      <BrandSplash ready={!loading} />
    </>
  );
}

export default function RootLayout() {
  const { colorScheme } = useColorScheme();

  return (
    <SafeAreaProvider>
      <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
      <SessionProvider>
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
