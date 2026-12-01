import { cva, type VariantProps } from 'class-variance-authority';
import { View, type ViewProps } from 'react-native';

import { Text, TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * The design system's status badge: a low-opacity tint of the status colour
 * behind text at full strength, in a pill so it can never be mistaken for a
 * button. Uppercase micro-copy, because these are read in a column at speed
 * rather than as part of a sentence.
 */
const badgeVariants = cva('flex-row items-center gap-1 self-start rounded-full px-2.5 py-1', {
  variants: {
    variant: {
      default: 'bg-structure-container',
      secondary: 'bg-secondary',
      destructive: 'bg-destructive-container',
      success: 'bg-success-container',
      warning: 'bg-warning-container',
      outline: 'border border-border',
    },
  },
  defaultVariants: { variant: 'default' },
});

const badgeTextVariants = cva('text-label-md uppercase', {
  variants: {
    variant: {
      default: 'text-structure-container-foreground',
      secondary: 'text-secondary-foreground',
      destructive: 'text-destructive-container-foreground',
      success: 'text-success-container-foreground',
      warning: 'text-warning-container-foreground',
      outline: 'text-muted-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
});

export type BadgeProps = ViewProps &
  VariantProps<typeof badgeVariants> & {
    label?: string;
  };

export function Badge({ className, variant, label, children, ...props }: BadgeProps) {
  return (
    <TextClassContext.Provider value={badgeTextVariants({ variant })}>
      <View className={cn(badgeVariants({ variant }), className)} {...props}>
        {label ? <Text>{label}</Text> : children}
      </View>
    </TextClassContext.Provider>
  );
}

export { badgeTextVariants, badgeVariants };
