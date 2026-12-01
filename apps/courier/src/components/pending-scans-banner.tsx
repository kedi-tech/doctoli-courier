import { CloudOff, TriangleAlert } from 'lucide-react-native';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useScanQueue } from '@/hooks/use-scan-queue';
import { rejectionMessage } from '@doctoli/domain/checkpoint';

export function pendingScansLabel(count: number): string {
  return count === 1 ? '1 scan en attente' : `${count} scans en attente`;
}

/** Visible whenever a scan is held on the device; icon plus words, never colour alone. */
export function PendingScansBanner() {
  const { pending, rejections, acknowledge } = useScanQueue();
  return (
    <>
      {rejections.map((rejected) => (
        <View
          key={rejected.key}
          accessibilityRole="alert"
          className="gap-2 rounded-md bg-destructive-container p-3">
          <View className="flex-row items-center gap-2">
            <Icon as={TriangleAlert} size={18} className="text-destructive" />
            <Text variant="small" className="flex-1">
              Scan refusé — course {rejected.orderId} : {rejectionMessage(rejected.reason)}
            </Text>
          </View>
          <Button variant="outline" size="sm" label="Compris" onPress={() => acknowledge(rejected.orderId)} />
        </View>
      ))}
      {pending > 0 ? (
        <View
          accessibilityRole="alert"
          className="flex-row items-center gap-2 rounded-md bg-warning-container p-3">
          <Icon as={CloudOff} size={18} className="text-warning-container-foreground" />
          <Text variant="small" className="flex-1 text-warning-container-foreground">
            {pendingScansLabel(pending)}
          </Text>
        </View>
      ) : null}
    </>
  );
}
