import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { courierApi, FAILURE_REASONS, getCurrentCourier, type FailureReason } from '@/api/client';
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
import { receptionCodeFromScan } from '@/lib/scan-payload';
import { goBackOr } from '@doctoli/domain/navigation';
import {
  isWellFormedReceptionCode,
  rejectionMessage,
  RECEPTION_CODE_LENGTH,
} from '@doctoli/domain/checkpoint';
import type { PublicOrderId } from '@doctoli/domain/dto';

const OFFLINE_NOTICE = 'Scan enregistré hors ligne — il sera envoyé dès le retour du réseau.';
const WRONG_CODE_NOTICE = 'Ce code ne correspond pas à cette course.';

/** Checkpoint 2: the patient's rotating QR, or the 6-digit code under it. */
export default function ReceptionScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const courier = getCurrentCourier();
  const busy = useRef(false);
  const gate = useRef(createScanGate()).current;
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'info' }>();
  const [confirmed, setConfirmed] = useState(false);
  const [queued, setQueued] = useState(false);
  const [failureOpen, setFailureOpen] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The "Livraison confirmée" pause must not navigate after the screen is gone.
  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  async function submit(signature: string) {
    if (busy.current || gate.isFinished() || !courier) return;
    busy.current = true;
    try {
      // The moment at the door, not the moment of sync.
      const scannedAt = new Date();
      const { point } = await resolveLocation();
      const outcome = await submitOrQueue('reception', {
        token: { checkpoint: 'reception', orderId: id as PublicOrderId, signature },
        scannedByCourierId: courier.id,
        location: point,
        scannedAt,
      });
      if (outcome.kind === 'queued') {
        gate.finish();
        setQueued(true);
        setMessage({ text: OFFLINE_NOTICE, tone: 'info' });
      } else if (outcome.verdict.ok) {
        gate.finish();
        setConfirmed(true);
        setMessage({ text: 'Livraison confirmée', tone: 'info' });
        leaveTimer.current = setTimeout(
          () => router.replace(`/mission/${id}?delivered=${scannedAt.getTime()}`),
          1200,
        );
      } else {
        setMessage({ text: rejectionMessage(outcome.verdict.reason), tone: 'error' });
      }
    } catch (e) {
      setMessage({ text: userMessage(e), tone: 'error' });
    } finally {
      busy.current = false;
    }
  }

  function onScanned(data: string) {
    if (!gate.accept(data)) return;
    // The QR carries the order id and the same 6-digit code the patient can
    // dictate, so a scan is submitted exactly as the typed code is.
    const scanned = receptionCodeFromScan(data, id);
    if (!scanned.ok) {
      setMessage({ text: WRONG_CODE_NOTICE, tone: 'error' });
      return;
    }
    void submit(scanned.code);
  }

  function onSubmitCode() {
    const trimmed = code.trim();
    if (!isWellFormedReceptionCode(trimmed)) {
      setMessage({ text: `Le code comporte ${RECEPTION_CODE_LENGTH} chiffres.`, tone: 'error' });
      return;
    }
    void submit(trimmed);
  }

  async function reportFailure(reason: FailureReason) {
    setFailureOpen(false);
    try {
      await courierApi.reportFailedDelivery(id as PublicOrderId, reason);
      router.replace(`/mission/${id}?failed=${reason}`);
    } catch (e) {
      setMessage({ text: userMessage(e), tone: 'error' });
    }
  }

  const finished = confirmed || queued;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: 24 }}
      contentContainerClassName="gap-4 px-gutter">
      <PendingScansBanner />
      <Text variant="h2">Confirmer la remise</Text>

      <Card className="gap-3 p-4">
        <Text variant="label">QR du patient</Text>
        <QrScanner onScanned={onScanned} disabled={finished} />
        <Input
          label="Code à 6 chiffres"
          keyboardType="number-pad"
          maxLength={RECEPTION_CODE_LENGTH}
          value={code}
          onChangeText={setCode}
          hint="À utiliser quand la caméra ou le réseau ne suit pas."
        />
        <Button label="Valider le code" disabled={finished || code.length === 0} onPress={onSubmitCode} />
      </Card>

      {message ? (
        <Text
          accessibilityRole="alert"
          className={message.tone === 'error' ? 'text-destructive' : 'text-foreground'}>
          {message.tone === 'error' ? 'Erreur : ' : ''}
          {message.text}
        </Text>
      ) : null}

      {message?.tone === 'error' && !finished ? (
        <Button
          label="Réessayer"
          onPress={() => {
            gate.retry();
            setMessage(undefined);
          }}
        />
      ) : null}

      {queued ? <Button label="Retour à la course" onPress={() => router.replace(`/mission/${id}`)} /> : null}

      <Button
        variant="outline"
        label="Signaler un échec"
        disabled={finished}
        onPress={() => setFailureOpen(true)}
      />
      <Button variant="ghost" label="Retour" onPress={() => goBackOr(router, `/mission/${id}`)} />

      <Dialog open={failureOpen} onOpenChange={setFailureOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Signaler un échec</DialogTitle>
            <DialogDescription>Pourquoi la livraison n’a-t-elle pas pu avoir lieu ?</DialogDescription>
          </DialogHeader>
          {(Object.keys(FAILURE_REASONS) as FailureReason[]).map((reason) => (
            <Button
              key={reason}
              variant="outline"
              label={FAILURE_REASONS[reason]}
              onPress={() => void reportFailure(reason)}
            />
          ))}
          <Button variant="ghost" label="Annuler" onPress={() => setFailureOpen(false)} />
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
}
