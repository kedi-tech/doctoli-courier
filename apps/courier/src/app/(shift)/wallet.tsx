import { CircleCheck, TriangleAlert } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { courierApi, subscribeToMockChanges } from '@/api/client';
import type { CompletedMission } from '@/api/contract';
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
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { userMessage } from '@/lib/errors';
import { singleFlight } from '@/lib/single-flight';
import { formatTimeHHmm } from '@/lib/wallet-format';
import { formatGnf, type Gnf } from '@doctoli/domain/money';

const TABULAR = { fontVariant: ['tabular-nums' as const] };

type WalletData = { balance: Gnf; completed: CompletedMission[] };

function fetchWallet(): Promise<WalletData> {
  return Promise.all([courierApi.getWalletBalance(), courierApi.listCompletedToday()]).then(
    ([balance, completed]) => ({ balance, completed }),
  );
}

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const [balance, setBalance] = useState<Gnf | null>(null);
  const [completed, setCompleted] = useState<CompletedMission[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The amount shown when the dialog opened: a later balance change must not alter what was confirmed. */
  const [amount, setAmount] = useState<Gnf | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  // Owned by the effect: a response that lands after unmount is dropped. A
  // successful refresh clears an error left over from an earlier failure.
  useEffect(() => {
    let live = true;
    const load = () => {
      fetchWallet().then(
        (data) => {
          if (!live) return;
          setBalance(data.balance);
          setCompleted(data.completed);
          setError(null);
        },
        (e: unknown) => {
          if (live) setError(userMessage(e));
        },
      );
    };
    load();
    const unsubscribe = subscribeToMockChanges(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  const empty = balance === 0;

  // Synchronous guard: two taps in one frame both see the same React state.
  const withdraw = useMemo(
    () =>
      singleFlight(async (confirmed: Gnf | null) => {
        if (confirmed === null) return;
        setBusy(true);
        setError(null);
        try {
          // The amount shown in the dialog, not whatever the balance is now:
          // the server refuses if the two differ.
          const { reference } = await courierApi.requestPayout(confirmed);
          setConfirming(false);
          setConfirmation(`Retrait demandé — référence ${reference}`);
        } catch (e) {
          setConfirming(false);
          setError(userMessage(e));
        } finally {
          setBusy(false);
          try {
            const data = await fetchWallet();
            setBalance(data.balance);
            setCompleted(data.completed);
          } catch {
            // The subscription will retry on the next change.
          }
        }
      }),
    [],
  );

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
      contentContainerClassName="gap-4 px-gutter">
      <Text variant="h2">Portefeuille</Text>

      <Card className="gap-3 p-4">
        <Text variant="label">Solde disponible</Text>
        <Text variant="h1" style={TABULAR}>
          {balance === null ? '…' : formatGnf(balance)}
        </Text>
        <Button
          label="Retirer"
          disabled={balance === null || empty || busy}
          onPress={() => {
            setConfirmation(null);
            setAmount(balance);
            setConfirming(true);
          }}
        />
        {empty ? <Text variant="muted">Aucun gain à retirer.</Text> : null}
      </Card>

      {confirmation ? (
        <View
          accessibilityRole="alert"
          className="flex-row items-center gap-2 rounded-md bg-success-container p-3">
          <Icon as={CircleCheck} size={18} className="text-success" />
          <Text variant="small" className="flex-1">
            {confirmation}
          </Text>
        </View>
      ) : null}
      {error ? (
        <View
          accessibilityRole="alert"
          className="flex-row items-center gap-2 rounded-md bg-destructive-container p-3">
          <Icon as={TriangleAlert} size={18} className="text-destructive" />
          <Text variant="small" className="flex-1">
            {error}
          </Text>
        </View>
      ) : null}

      <Text variant="h3">Courses livrées aujourd’hui</Text>
      {completed.length === 0 ? (
        <Text variant="muted">Aucune course livrée aujourd’hui.</Text>
      ) : (
        <Card className="p-0">
          {completed.map((mission, index) => (
            <View
              key={mission.id}
              className={
                index === 0
                  ? 'flex-row items-center gap-3 p-4'
                  : 'flex-row items-center gap-3 border-t border-border p-4'
              }>
              <View className="flex-1">
                <Text variant="small">{mission.pharmacyName}</Text>
                <Text variant="muted" style={TABULAR}>
                  Livrée à {formatTimeHHmm(mission.deliveredAt)}
                </Text>
              </View>
              <Text variant="small" style={TABULAR}>
                {formatGnf(mission.fee)}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <Dialog open={confirming} onOpenChange={(open) => !busy && setConfirming(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Retirer mes gains</DialogTitle>
            <DialogDescription>
              {`Retirer ${amount === null ? '' : formatGnf(amount)} vers votre compte Mobile Money ?`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" label="Annuler" disabled={busy} onPress={() => setConfirming(false)} />
            <Button label="Retirer" disabled={busy} onPress={() => void withdraw(amount)} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
}
