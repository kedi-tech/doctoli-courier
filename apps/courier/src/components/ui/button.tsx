import { cva, type VariantProps } from 'class-variance-authority';
import { Pressable, type PressableProps } from 'react-native';

import { Text, TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * shadcn's Button variants, one for one.
 *
 * `active:` replaces the web's `hover:` — a counter tablet has no pointer, and
 * the press state is the only affordance a pharmacist gets that a tap landed.
 * Targets are 44dp+ throughout because this is used standing up, quickly,
 * sometimes with gloves on.
 */
const buttonVariants = cva(
  // On press the surface darkens rather than lifting: a tactile "click" with
  // no movement in z-space, which is what the design system asks for.
  'flex-row items-center justify-center gap-2 rounded-md active:opacity-90',
  {
    variants: {
      variant: {
        default: 'bg-primary active:bg-primary/90',
        /** Deep Healthcare Blue: a structural action, not a dispensing one. */
        structure: 'bg-structure active:bg-structure/90',
        destructive: 'bg-destructive active:bg-destructive/90',
        success: 'bg-success active:bg-success/90',
        outline: 'border border-border bg-card active:bg-accent',
        secondary: 'bg-secondary active:bg-secondary/80',
        ghost: 'active:bg-accent',
        link: '',
      },
      size: {
        // 48dp is the tablet touch height from the spec; nothing drops below
        // the 44dp floor, gloves and a busy counter being the reason.
        default: 'h-12 px-5',
        sm: 'h-touch rounded-md px-3',
        lg: 'h-14 rounded-lg px-8',
        icon: 'h-touch w-touch',
      },
      disabled: {
        true: 'opacity-50',
        false: '',
      },
    },
    defaultVariants: { variant: 'default', size: 'default', disabled: false },
  },
);

/** The text colour that goes with each background. Applied via context. */
const buttonTextVariants = cva('text-body-lg font-semibold', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      structure: 'text-structure-foreground',
      destructive: 'text-destructive-foreground',
      success: 'text-success-foreground',
      outline: 'text-foreground',
      secondary: 'text-secondary-foreground',
      ghost: 'text-foreground',
      link: 'text-primary underline',
    },
    size: {
      default: '',
      sm: 'text-body-md',
      lg: 'text-title-lg',
      icon: '',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export type ButtonProps = Omit<PressableProps, 'children'> &
  VariantProps<typeof buttonVariants> & {
    /** Convenience: renders a correctly-coloured label without a child Text. */
    label?: string;
    children?: React.ReactNode;
  };

export function Button({
  className,
  variant,
  size,
  label,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <TextClassContext.Provider value={buttonTextVariants({ variant, size })}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        className={cn(buttonVariants({ variant, size, disabled: !!disabled }), className)}
        {...props}>
        {label ? <Text>{label}</Text> : children}
      </Pressable>
    </TextClassContext.Provider>
  );
}

export { buttonTextVariants, buttonVariants };
