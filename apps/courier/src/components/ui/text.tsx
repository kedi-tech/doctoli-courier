import { cva, type VariantProps } from 'class-variance-authority';
import { createContext, useContext } from 'react';
import { Text as RNText, type TextProps } from 'react-native';

import { cn } from '@/lib/utils';

/**
 * shadcn's typography, as a component rather than a set of prose classes.
 *
 * React Native has no cascade, so `text-muted-foreground` on a parent does not
 * reach the text inside it. The context below restores just enough of that: a
 * Card can set a class once and the Text elements under it inherit it, which
 * is what keeps every screen from repeating the same colour on every line.
 */
const TextClassContext = createContext<string | undefined>(undefined);

const textVariants = cva('text-foreground', {
  variants: {
    variant: {
      default: 'text-body-lg',
      lead: 'text-body-lg text-muted-foreground',
      large: 'text-title-lg',
      small: 'text-body-md font-medium',
      muted: 'text-body-md text-muted-foreground',
      /** Uppercase micro-copy: column headers, field labels, section rules. */
      label: 'text-label-md uppercase text-muted-foreground',
      h1: 'text-display-lg',
      h2: 'text-headline-md',
      h3: 'text-title-lg',
      /**
       * Monospaced by rule, for anything that has to line up in a column:
       * stock counts, prices, order ids. Proportional digits make a table of
       * quantities impossible to scan vertically.
       */
      mono: 'font-mono text-body-md font-medium',
    },
  },
  defaultVariants: { variant: 'default' },
});

export type TextComponentProps = TextProps & VariantProps<typeof textVariants>;

export function Text({ className, variant, ...props }: TextComponentProps) {
  const inherited = useContext(TextClassContext);
  return <RNText className={cn(textVariants({ variant }), inherited, className)} {...props} />;
}

export { TextClassContext, textVariants };
