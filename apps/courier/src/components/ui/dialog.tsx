import { Modal, Pressable, View, type ViewProps } from 'react-native';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
};

/**
 * shadcn's Dialog over React Native's Modal.
 *
 * Radix is not available here, so the parts that Radix would give for free are
 * done by hand: the backdrop closes on press, and the content stops the press
 * from bubbling through to it. `Modal` already traps focus and handles the
 * Android back button, which is the rest of what the primitive was for.
 */
export function Dialog({ open, onOpenChange, children }: DialogProps) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => onOpenChange(false)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fermer"
        className="flex-1 items-center justify-center bg-black/50 p-6"
        onPress={() => onOpenChange(false)}>
        {/* Swallows the press so a tap inside the card does not dismiss it. */}
        <Pressable className="w-full max-w-lg" onPress={(e) => e.stopPropagation()}>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function DialogContent({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn('gap-4 rounded-xl border border-border bg-card p-5', className)}
      {...props}
    />
  );
}

export function DialogHeader({ className, ...props }: ViewProps) {
  return <View className={cn('gap-1.5', className)} {...props} />;
}

export function DialogTitle({ className, ...props }: React.ComponentProps<typeof Text>) {
  return <Text variant="h3" className={className} {...props} />;
}

export function DialogDescription({ className, ...props }: React.ComponentProps<typeof Text>) {
  return <Text variant="muted" className={className} {...props} />;
}

export function DialogFooter({ className, ...props }: ViewProps) {
  return <View className={cn('flex-row justify-end gap-2', className)} {...props} />;
}
