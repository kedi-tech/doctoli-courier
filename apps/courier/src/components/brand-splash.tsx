import * as SplashScreen from 'expo-splash-screen';
import { Bike } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, FadeOut } from 'react-native-reanimated';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

/**
 * The DÔCTÔLI splash, matched to the pharmacy and patient apps'.
 *
 * It stays up until the session restore finishes rather than for a fixed
 * interval, so a signed-in courier never sees the phone-number screen flash
 * past on launch. A floor of MIN_VISIBLE_MS keeps it from strobing when the
 * read is instant.
 */

const MIN_VISIBLE_MS = 900;
const FADE_MS = 350;

export function BrandSplash({ ready }: { ready: boolean }) {
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    // Hand off from the native splash as soon as this has painted, so there is
    // no gap of blank window between the two.
    SplashScreen.hideAsync().catch(() => {});
    const timer = setTimeout(() => setMinimumElapsed(true), MIN_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (ready && minimumElapsed) {
      const timer = setTimeout(() => setHidden(true), FADE_MS);
      return () => clearTimeout(timer);
    }
  }, [ready, minimumElapsed]);

  if (hidden) return null;

  return (
    <Animated.View
      pointerEvents="none"
      exiting={FadeOut.duration(FADE_MS).easing(Easing.out(Easing.quad))}
      className="absolute inset-0 z-50 items-center justify-center"
      // Matches the native splash background in app.json, so the handoff
      // between the two is invisible rather than a colour flash.
      style={{ backgroundColor: '#006c49' }}>
      <View className="items-center gap-3">
        <View className="h-16 w-16 items-center justify-center rounded-lg bg-white/15">
          <Icon as={Bike} size={34} className="text-white" />
        </View>
        <Text className="text-4xl font-bold tracking-[2px] text-white">DÔCTÔLI</Text>
        <View className="h-0.5 w-12 rounded-full bg-white/70" />
        <Text className="text-label-md text-white/90">Coursier</Text>
      </View>
    </Animated.View>
  );
}
