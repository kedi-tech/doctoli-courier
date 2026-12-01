import { CameraView, useCameraPermissions } from 'expo-camera';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

/** Camera on a QR, or the permission prompt. Fires on every frame that decodes. */
export function QrScanner({ onScanned, disabled }: { onScanned: (data: string) => void; disabled?: boolean }) {
  const [permission, requestPermission] = useCameraPermissions();

  if (!permission?.granted) {
    return (
      <View className="gap-2">
        <Text variant="muted">L’appareil photo est nécessaire pour scanner le code.</Text>
        <Button variant="outline" label="Autoriser l’appareil photo" onPress={requestPermission} />
      </View>
    );
  }
  return (
    <View className="h-56 overflow-hidden rounded-xl border border-border">
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={disabled ? undefined : ({ data }) => onScanned(data)}
      />
    </View>
  );
}
