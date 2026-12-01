import { Bike, UserRound, Wallet } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = { index: Bike, wallet: Wallet, profile: UserRound };
const LABELS: Record<string, string> = { index: 'Courses', wallet: 'Portefeuille', profile: 'Profil' };

/** Typed structurally: expo-router does not re-export the react-navigation types. */
export type ShiftNavProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  emitter: {
    emit(event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }): { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
};

export function ShiftNav({ state, emitter, navigateToTab }: ShiftNavProps) {
  const insets = useSafeAreaInsets();

  return (
    <View style={{ paddingBottom: insets.bottom }} className="flex-row border-t border-border bg-card">
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            className="h-16 flex-1 items-center justify-center gap-0.5">
            <Icon
              as={ICONS[route.name] ?? Bike}
              size={22}
              className={cn(focused ? 'text-primary' : 'text-muted-foreground')}
            />
            <Text
              className={cn(
                'text-label-sm',
                focused ? 'font-semibold text-primary' : 'text-muted-foreground',
              )}>
              {LABELS[route.name] ?? route.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
