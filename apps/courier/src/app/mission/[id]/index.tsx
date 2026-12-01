import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, Phone, TriangleAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { courierApi, FAILURE_REASONS, subscribeToMockChanges, type FailureReason } from '@/api/client';
import { PendingScansBanner } from '@/components/pending-scans-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { isFailureReason } from '@/lib/failure-reasons';
import { userMessage } from '@/lib/errors';
import { goBackOr } from '@doctoli/domain/navigation';
import { hasDropoff, type CourierOrderView, type PublicOrderId } from '@doctoli/domain/dto';
import { OrderStatus } from '@doctoli/domain/order';

function formatTime(date: Date): string {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/**
 * The hub of one mission. What it shows depends on the stage: before pickup the
 * dropoff does not exist on the view, so there is nothing here to leak.
 */
export default function MissionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string; delivered?: string; failed?: string }>();
  const id = params.id as PublicOrderId;
  const [view, setView] = useState<CourierOrderView>();
  const [error, setError] = useState<string>();

  // Keyed on the id: a response for a previous mission that lands after the
  // id changed (or after unmount) is dropped rather than shown on this one.
  useEffect(() => {
    let live = true;
    const load = () => {
      courierApi.getMission(id).then(
        (next) => {
          if (!live) return;
          setView(next);
          setError(undefined);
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
  }, [id]);

  const deliveredAt = params.delivered ? new Date(Number(params.delivered)) : undefined;
  const failedReason = params.failed && isFailureReason(params.failed) ? params.failed : undefined;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
      contentContainerClassName="gap-4 px-gutter">
      <PendingScansBanner />

      {deliveredAt ? (
        <Card className="gap-2 p-4">
          <View className="flex-row items-center gap-2">
            <Icon as={CheckCircle2} size={22} className="text-success" />
            <Text variant="h3">Livrée</Text>
          </View>
          <Text variant="muted">À {formatTime(deliveredAt)}</Text>
        </Card>
      ) : null}

      {error && !deliveredAt ? (
        <Text accessibilityRole="alert" className="text-destructive">
          {error}
        </Text>
      ) : null}

      {view && !deliveredAt ? (
        <>
          <Card className="gap-1 p-4">
            <Text variant="label">Pharmacie</Text>
            <Text variant="h3">{view.pharmacy.name}</Text>
            <Text variant="muted">{view.pharmacy.addressDescription}</Text>
            {'deliveryZone' in view ? <Text variant="muted">Zone : {view.deliveryZone}</Text> : null}
          </Card>

          {view.stage !== 'delivery' ? (
            <Button
              label="Récupérer à la pharmacie"
              size="lg"
              onPress={() => router.push(`/mission/${id}/pickup`)}
            />
          ) : null}

          {hasDropoff(view) ? (
            <>
              <Card className="gap-2 p-4">
                <Text variant="label">Livraison</Text>
                <Text variant="h3">{view.dropoff.patientFirstName}</Text>
                <Text>{view.dropoff.description}</Text>
                {view.dropoff.arrivalNote ? <Text variant="muted">{view.dropoff.arrivalNote}</Text> : null}
                <Button
                  variant="outline"
                  accessibilityLabel={`Appeler ${view.dropoff.patientFirstName}`}
                  onPress={() => void Linking.openURL(`tel:${view.dropoff.proxyPhone}`)}>
                  <Icon as={Phone} size={18} className="text-foreground" />
                  <Text className="font-semibold">Appeler</Text>
                </Button>
              </Card>

              {view.status === OrderStatus.LIVRAISON_ECHOUEE ? (
                <Card className="flex-row items-center gap-2 p-4">
                  <Icon as={TriangleAlert} size={22} className="text-destructive" />
                  <Text variant="h3" className="flex-1">
                    Échec : {failedReason ? FAILURE_REASONS[failedReason as FailureReason] : 'livraison non remise'}
                  </Text>
                  <Badge variant="destructive" label="Échec" />
                </Card>
              ) : (
                <Button
                  label="Confirmer la remise"
                  size="lg"
                  onPress={() => router.push(`/mission/${id}/reception`)}
                />
              )}
            </>
          ) : null}
        </>
      ) : null}

      <Button variant="outline" label="Retour" onPress={() => goBackOr(router, '/(shift)')} />
    </ScrollView>
  );
}
