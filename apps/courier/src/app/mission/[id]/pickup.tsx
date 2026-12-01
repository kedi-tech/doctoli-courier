import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getCurrentCourier } from '@/api/client';
import { PendingScansBanner } from '@/components/pending-scans-banner';
import { QrScanner } from '@/components/qr-scanner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { resolveLocation } from '@/hooks/use-offers';
import { submitOrQueue } from '@/hooks/use-scan-queue';
import { createScanGate } from '@/lib/scan-gate';
import { userMessage } from '@/lib/errors';
import { courierBadgePayload, parsePickupPayload, PICKUP_QR_PREFIX } from '@/lib/scan-payload';
import { goBackOr } from '@doctoli/domain/navigation';
import { rejectionMessage } from '@doctoli/domain/checkpoint';
import type { PublicOrderId } from '@doctoli/domain/dto';

const OFFLINE_NOTICE = 'Scan enregistré hors ligne — il sera envoyé dès le retour du réseau.';
const WRONG_CODE_NOTICE = 'Ce code ne correspond pas à cette course.';

type Message = { text: string; tone: 'error' | 'info' };

/** Checkpoint 1. Nothing about the delivery address is read or shown here. */
export default function PickupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const courier = getCurrentCourier();
  const busy = useRef(false);
  const gate = useRef(createScanGate()).current;
  const [scannerOpen, setScannerOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [labelCode, setLabelCode] = useState('');
  const [modalMessage, setModalMessage] = useState<Message>();
  const [message, setMessage] = useState<Message>();
  const [done, setDone] = useState(false);

  function openScanner() {
    gate.retry();
    setModalMessage(undefined);
    setLabelCode('');
    setScannerOpen(true);
  }

  async function onScanned(data: string) {
    if (busy.current || !courier || !gate.accept(data)) return;
    const parsed = parsePickupPayload(data);
    if (!parsed || parsed.orderId !== id) {
      setModalMessage({ text: WRONG_CODE_NOTICE, tone: 'error' });
      return;
    }
    busy.current = true;
    setChecking(true);
    setModalMessage(undefined);
    try {
      const scannedAt = new Date();
      const { point } = await resolveLocation();
      const outcome = await submitOrQueue('pickup', {
        token: { checkpoint: 'pickup', orderId: id as PublicOrderId, signature: parsed.signature },
        scannedByCourierId: courier.id,
        location: point,
        scannedAt,
      });
      if (outcome.kind === 'queued') {
        gate.finish();
        setDone(true);
        setScannerOpen(false);
        setMessage({ text: OFFLINE_NOTICE, tone: 'info' });
      } else if (outcome.verdict.ok) {
        gate.finish();
        setScannerOpen(false);
        router.replace(`/mission/${id}`);
      } else {
        setModalMessage({ text: rejectionMessage(outcome.verdict.reason), tone: 'error' });
      }
    } catch (e) {
      setModalMessage({ text: userMessage(e), tone: 'error' });
    } finally {
      busy.current = false;
      setChecking(false);
    }
  }

  /** The code printed under the label QR (the order number), typed by hand. */
  function onSubmitCode() {
    const code = labelCode.trim().toUpperCase();
    if (!code) return;
    // A typed code is a deliberate new attempt, even if it repeats the last one.
    gate.retry();
    void onScanned(`${PICKUP_QR_PREFIX}${code}`);
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
      contentContainerClassName="gap-4 px-gutter">
      <PendingScansBanner />
      <Text variant="h2">Récupérer à la pharmacie</Text>

      {courier ? (
        <Card className="items-center gap-3 p-4">
          <Text variant="label">Votre badge coursier</Text>
          <View className="rounded-xl bg-white p-4">
            <QRCode value={courierBadgePayload(courier.id)} size={160} />
          </View>
          <Text variant="h3" style={{ letterSpacing: 2 }}>
            {courier.badgeCode}
          </Text>
          <Text variant="muted" className="text-center">
            Le pharmacien le scanne ou saisit ce code pour vous remettre le sachet.
          </Text>
        </Card>
      ) : null}

      <Card className="gap-3 p-4">
        <Text variant="label">Étiquette du sachet</Text>
        <Text variant="muted">
          Scannez le QR collé sur le sachet pour confirmer que vous l’avez pris en charge.
        </Text>
        <Button
          label={done ? 'Étiquette enregistrée' : 'Scanner l’étiquette'}
          disabled={done}
          onPress={openScanner}
        />
      </Card>

      {message ? (
        <Text
          accessibilityRole="alert"
          className={message.tone === 'error' ? 'text-destructive' : 'text-foreground'}>
          {message.tone === 'error' ? 'Erreur : ' : ''}
          {message.text}
        </Text>
      ) : null}

      <Button variant="outline" label="Retour" onPress={() => goBackOr(router, `/mission/${id}`)} />

      <Dialog open={scannerOpen} onOpenChange={(open) => !checking && setScannerOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Scanner l’étiquette</DialogTitle>
            <DialogDescription>Placez le QR du sachet dans le cadre.</DialogDescription>
          </DialogHeader>

          {/* Mounted only while the modal is open, so the camera is off otherwise. */}
          {scannerOpen ? (
            <QrScanner onScanned={(data) => void onScanned(data)} disabled={checking || done} />
          ) : null}

          <Input
            label="Ou saisissez le code de l’étiquette"
            placeholder={id}
            autoCapitalize="characters"
            autoCorrect={false}
            value={labelCode}
            onChangeText={setLabelCode}
            onSubmitEditing={onSubmitCode}
            hint="Le numéro imprimé sous le QR, si la caméra ne lit pas."
          />

          {modalMessage ? (
            <Text
              accessibilityRole="alert"
              className={modalMessage.tone === 'error' ? 'text-destructive' : 'text-foreground'}>
              {modalMessage.tone === 'error' ? 'Erreur : ' : ''}
              {modalMessage.text}
            </Text>
          ) : null}

          {modalMessage?.tone === 'error' ? (
            <Button
              variant="secondary"
              label="Scanner à nouveau"
              onPress={() => {
                gate.retry();
                setModalMessage(undefined);
              }}
            />
          ) : null}

          <Button
            label={checking ? 'Vérification…' : 'Valider le code'}
            disabled={checking || labelCode.trim().length === 0}
            onPress={onSubmitCode}
          />
          <Button
            variant="outline"
            label="Fermer"
            disabled={checking}
            onPress={() => setScannerOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
}
