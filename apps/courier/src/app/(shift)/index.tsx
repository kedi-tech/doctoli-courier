import { useRouter } from 'expo-router';
import { ChevronRight, MapPinOff } from 'lucide-react-native';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OfferCard } from '@/components/offer-card';
import { PendingScansBanner } from '@/components/pending-scans-banner';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useOffers } from '@/hooks/use-offers';
import { formatGnf } from '@doctoli/domain/money';

export default function CoursesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { online, offers, missions, notice, error, busy, setOnline, accept, decline } = useOffers();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
      contentContainerClassName="gap-4 px-gutter">
      <PendingScansBanner />

      <Card className="flex-row items-center justify-between gap-3 p-4">
        <View className="flex-1 gap-1">
          <Text variant="h3">{online ? 'En ligne' : 'Hors ligne'}</Text>
          <Badge variant={online ? 'success' : 'secondary'} label={online ? 'Disponible' : 'Indisponible'} />
        </View>
        <Switch
          accessibilityLabel="Disponibilité"
          accessibilityHint={online ? 'Passer hors ligne' : 'Passer en ligne'}
          value={online}
          disabled={busy}
          onValueChange={(next) => void setOnline(next)}
        />
      </Card>

      {notice ? (
        <View className="flex-row items-center gap-2 rounded-md bg-warning-container p-3">
          <Icon as={MapPinOff} size={18} className="text-warning-container-foreground" />
          <Text variant="small" className="flex-1 text-warning-container-foreground">
            {notice}
          </Text>
        </View>
      ) : null}

      {error ? (
        <Text accessibilityRole="alert" className="text-destructive">
          {error}
        </Text>
      ) : null}

      {missions.length > 0 ? (
        <View className="gap-2">
          <Text variant="label">En cours</Text>
          {missions.map((mission) => (
            <Pressable
              key={mission.id}
              accessibilityRole="button"
              accessibilityLabel={`En cours : ${mission.pharmacy.name}`}
              onPress={() => router.push(`/mission/${mission.id}`)}>
              <Card className="flex-row items-center gap-3 p-4">
                <View className="flex-1 gap-0.5">
                  <Badge variant="warning" label="En cours" />
                  <Text variant="h3">{mission.pharmacy.name}</Text>
                  {'deliveryZone' in mission ? (
                    <Text variant="muted">{mission.deliveryZone}</Text>
                  ) : null}
                  <Text variant="small" style={{ fontVariant: ['tabular-nums'] }}>
                    {formatGnf(mission.courierFee)}
                  </Text>
                </View>
                <Icon as={ChevronRight} size={22} className="text-muted-foreground" />
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      {!online ? (
        <Text variant="muted" className="py-6 text-center">
          Vous êtes hors ligne. Passez en ligne pour recevoir des courses.
        </Text>
      ) : offers.length === 0 ? (
        <Text variant="muted" className="py-6 text-center">
          Aucune course disponible pour le moment.
        </Text>
      ) : (
        <View className="gap-3">
          <Text variant="label">Courses disponibles</Text>
          {offers.map((offer) => (
            <OfferCard
              key={offer.id}
              offer={offer}
              onAccept={() => void accept(offer.id)}
              onDecline={() => void decline(offer.id)}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}
