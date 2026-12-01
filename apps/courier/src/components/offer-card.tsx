import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { formatCountdown, formatDistanceKm } from '@/lib/offers';
import type { CourierMissionOffer } from '@doctoli/domain/dto';
import { formatGnf } from '@doctoli/domain/money';

/** Re-renders every second; returns the current time. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

type Props = {
  offer: CourierMissionOffer;
  onAccept: () => void;
  onDecline: () => void;
};

export function OfferCard({ offer, onAccept, onDecline }: Props) {
  const remaining = offer.offerExpiresAt.getTime() - useNow();
  const expired = remaining <= 0;

  return (
    <Card className="gap-3 p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-0.5">
          <Text variant="h3">{offer.pharmacy.name}</Text>
          <Text variant="muted">
            {offer.deliveryZone} · {formatDistanceKm(offer.approximateDistanceKm)}
          </Text>
        </View>
        <Text className="text-title-lg font-semibold text-primary" style={{ fontVariant: ['tabular-nums'] }}>
          {formatGnf(offer.courierFee)}
        </Text>
      </View>

      <Text
        variant="small"
        className={expired ? 'text-destructive' : undefined}
        style={{ fontVariant: ['tabular-nums'] }}>
        {expired ? 'Offre expirée' : `Expire dans ${formatCountdown(remaining)}`}
      </Text>

      <View className="flex-row gap-3">
        <Button variant="outline" label="Refuser" className="flex-1" onPress={onDecline} disabled={expired} />
        <Button label="Accepter" className="flex-1" onPress={onAccept} disabled={expired} />
      </View>
    </Card>
  );
}
