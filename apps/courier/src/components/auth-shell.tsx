import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';

/** Sign-in frame: wordmark above a form card, sized for a phone. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-background">
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
        contentContainerClassName="grow justify-center px-gutter"
        keyboardShouldPersistTaps="handled">
        <View className="mx-auto w-full max-w-md gap-gutter">
          <View className="items-center gap-1">
            <Text className="text-headline-md tracking-[2px] text-primary">DÔCTÔLI</Text>
            <Text variant="label">Coursier</Text>
          </View>
          <Card className="gap-6 p-6">{children}</Card>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
