import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getCurrentCourier } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Text } from '@/components/ui/text';
import { useScanQueue } from '@/hooks/use-scan-queue';
import { useSession } from '@/hooks/use-session';
import { userMessage } from '@/lib/errors';
import { formatPhoneGroups } from '@/lib/wallet-format';

/** Pending scans stay on the device: signing out never clears the queue. */
function signOutDescription(pending: number): string {
  return pending > 0
    ? `${pending} scan(s) en attente seront envoyés à votre prochaine connexion.`
    : 'Vous devrez vous reconnecter avec votre code reçu par SMS.';
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { session, signOut } = useSession();
  const { pending } = useScanQueue();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const courier = getCurrentCourier();
  const fullName = courier?.fullName ?? session?.fullName ?? '';
  const initials = courier?.initials ?? session?.initials ?? '';

  async function confirmSignOut() {
    setBusy(true);
    try {
      await signOut();
    } catch (e) {
      setConfirming(false);
      setError(userMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
      contentContainerClassName="gap-4 px-gutter">
      <Text variant="h2">Profil</Text>

      <Card className="items-center gap-3 p-6">
        <View
          accessibilityLabel={`Initiales ${initials}`}
          className="h-20 w-20 items-center justify-center rounded-full bg-primary">
          <Text className="text-headline-md font-semibold text-primary-foreground">{initials}</Text>
        </View>
        <Text variant="h3">{fullName}</Text>
      </Card>

      <Card className="gap-3 p-4">
        <View className="gap-1">
          <Text variant="label">Téléphone</Text>
          <Text style={{ fontVariant: ['tabular-nums'] }}>
            {session ? formatPhoneGroups(session.phone) : '—'}
          </Text>
        </View>
        <View className="gap-1">
          <Text variant="label">Code badge</Text>
          <Text variant="mono">{courier?.badgeCode ?? '—'}</Text>
        </View>
      </Card>

      {error ? (
        <Text accessibilityRole="alert" variant="small" className="text-destructive">
          {error}
        </Text>
      ) : null}

      <Button variant="outline" label="Se déconnecter" onPress={() => setConfirming(true)} />

      <Dialog open={confirming} onOpenChange={(open) => !busy && setConfirming(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Se déconnecter ?</DialogTitle>
            <DialogDescription>{signOutDescription(pending)}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" label="Annuler" disabled={busy} onPress={() => setConfirming(false)} />
            <Button
              variant="destructive"
              label="Se déconnecter"
              disabled={busy}
              onPress={() => void confirmSignOut()}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
}
