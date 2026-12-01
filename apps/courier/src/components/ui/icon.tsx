import type { LucideIcon, LucideProps } from 'lucide-react-native';
import { cssInterop } from 'nativewind';

/**
 * Real vector icons, driven by the same colour tokens as everything else.
 *
 * Glyphs typed into a `<Text>` — ✚, ◫, ⇥ — render as whatever the platform
 * font happens to have: a different shape on Android than on iOS, and on a
 * counter tablet with a stripped font set, often a tofu box. Lucide draws them
 * as SVG paths, so a pharmacist sees the same icon on every device.
 *
 * The interop is applied once, to this wrapper, rather than per icon: that is
 * what maps `className` onto the SVG's `color`, and it lets
 * `<Icon as={Pill} className="text-primary" />` follow the theme — light,
 * dark, container tints — instead of carrying a hard-coded hex.
 */
export type IconProps = LucideProps & {
  /** The lucide icon to draw, e.g. `Pill`. */
  as: LucideIcon;
  className?: string;
};

function IconImpl({ as: LucideGlyph, size = 20, ...props }: IconProps) {
  return <LucideGlyph size={size} {...props} />;
}

export const Icon = cssInterop(IconImpl, {
  className: { target: 'style', nativeStyleToProp: { color: true, opacity: true } },
}) as typeof IconImpl;
