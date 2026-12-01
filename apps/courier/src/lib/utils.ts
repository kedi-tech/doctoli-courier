import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * The design system's type scale is named by role (`text-title-lg`) rather
 * than by size (`text-lg`), which tailwind-merge cannot infer: it sees
 * `text-<unknown>` and files it under text-*colour*. Left alone it would then
 * treat `text-body-md text-muted-foreground` as two competing colours and drop
 * the size — silently, and only where a className is passed.
 *
 * Registering the scale is what makes size and colour independent again.
 */
const FONT_SIZES = [
  'label-sm',
  'label-md',
  'body-sm',
  'body-md',
  'body-lg',
  'title-md',
  'title-lg',
  'headline-sm',
  'headline-md',
  'display-lg',
] as const;

const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: [...FONT_SIZES] }],
    },
  },
});

/**
 * Merges class strings so a caller's `className` always wins over a
 * component's defaults, rather than losing to whichever Tailwind emitted last.
 * Same helper shadcn/ui ships on the web; it behaves identically here because
 * NativeWind resolves the same class names.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
