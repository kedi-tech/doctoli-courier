import { useRouter } from 'expo-router';
import { Phone } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { authApi, UNKNOWN_COURIER_MESSAGE } from '@/api/client';
import { AuthShell } from '@/components/auth-shell';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { formatPhone, isValidGuineanMobile, normalisePhone } from '@doctoli/domain/session';

/** A courier is enrolled by DÔCTÔLI: an unknown number is turned away, not offered a form. */
const REFUSALS: Record<string, string> = {
  unknown_account: UNKNOWN_COURIER_MESSAGE,
  account_suspended: 'Ce compte coursier est suspendu. Contactez DÔCTÔLI.',
};

// Demo only: the first courier enrolled in the mock.
const MOCK_ENROLLED_PHONE = '620114477';

export default function PhoneScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const valid = isValidGuineanMobile(phone);

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await authApi.requestOtp(phone);
      if (!result.ok) {
        setError(REFUSALS[result.reason] ?? UNKNOWN_COURIER_MESSAGE);
        return;
      }
      router.push({
        pathname: '/(auth)/otp',
        params: { challengeId: result.challenge.challengeId, phone: normalisePhone(phone) },
      });
    } catch {
      setError('Impossible d’envoyer le code. Réessayez.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell>
      <View className="gap-1">
        <Text variant="h2">Connexion</Text>
        <Text variant="muted">Connectez-vous avec le numéro enregistré auprès de DÔCTÔLI.</Text>
      </View>

      <View className="gap-4">
        <Input
          label="Numéro de téléphone"
          value={formatPhone(phone)}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoFocus
          placeholder="6XX XX XX XX"
          error={error}
        />
        <Button size="lg" disabled={!valid || busy} onPress={submit}>
          <Icon as={Phone} size={20} className="text-primary-foreground" />
          <Text>{busy ? 'Envoi…' : 'Recevoir le code'}</Text>
        </Button>
      </View>

      <Text variant="muted" className="text-center">
        Démonstration : le coursier inscrit est le {formatPhone(MOCK_ENROLLED_PHONE)}.
      </Text>
    </AuthShell>
  );
}
