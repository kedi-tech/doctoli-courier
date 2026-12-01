import { View, type ViewProps } from 'react-native';

import { Text, TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * Level 1: white on the cool canvas, delimited by a 1px outline rather than a
 * shadow. `selected` adds the 4px left accent the design system specifies for
 * the active row in a list — visible from an arm's length away, and it does
 * not reflow the row the way a border on all four sides would.
 */
export function Card({
  className,
  selected,
  ...props
}: ViewProps & { selected?: boolean }) {
  return (
    <TextClassContext.Provider value="text-card-foreground">
      <View
        className={cn(
          'rounded-lg border border-border bg-card',
          selected && 'border-l-4 border-l-primary',
          className,
        )}
        {...props}
      />
    </TextClassContext.Provider>
  );
}

export function CardHeader({ className, ...props }: ViewProps) {
  return <View className={cn('gap-1.5 p-gutter', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.ComponentProps<typeof Text>) {
  return <Text variant="h3" className={cn('leading-none', className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.ComponentProps<typeof Text>) {
  return <Text variant="muted" className={className} {...props} />;
}

export function CardContent({ className, ...props }: ViewProps) {
  return <View className={cn('gap-3 p-gutter pt-0', className)} {...props} />;
}

export function CardFooter({ className, ...props }: ViewProps) {
  // Never below 8px between interactive elements: on a tablet used standing
  // up, tighter than that is how the wrong button gets pressed.
  return <View className={cn('flex-row items-center gap-2 p-gutter pt-0', className)} {...props} />;
}
