import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type InputProps = TextInputProps & {
  /** Rendered above the field; also becomes the accessibility label. */
  label?: string;
  /** Turns the field red and shows the message underneath. */
  error?: string;
  hint?: string;
};

/**
 * shadcn's Input, with the focus ring done in JS because React Native has no
 * `:focus`. The ring matters here: the counter runs on a tablet that is often
 * paired with a keyboard, and losing track of which field is focused is how a
 * quantity ends up in the price box.
 */
export function Input({ className, label, error, hint, ...props }: InputProps) {
  const [focused, setFocused] = useState(false);

  return (
    <View className="gap-1.5">
      {/* The label sits above the field and stays there. On a counter tablet
          a placeholder-as-label disappears the moment typing starts, which is
          exactly when a pharmacist looks up to check what they are filling. */}
      {label ? <Text variant="label">{label}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="hsl(var(--muted-foreground))"
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        className={cn(
          'h-12 rounded-md border border-input bg-card px-3 text-body-lg text-foreground',
          focused && 'border-2 border-ring',
          error && 'border-2 border-destructive',
          props.editable === false && 'opacity-50',
          className,
        )}
        {...props}
      />
      {error ? (
        <Text variant="small" className="text-destructive">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="muted">{hint}</Text>
      ) : null}
    </View>
  );
}
