import { Pressable, ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * Past three tabs the labels stop fitting on a phone, and a clipped "À rem…"
 * is worse than a swipe: the counter reads these to decide what to do next.
 * So beyond that the strip scrolls horizontally instead of dividing the width
 * further.
 */
const SCROLL_THRESHOLD = 3;

export type TabItem<T extends string> = {
  value: T;
  label: string;
  /** Rendered as a count pill; omitted when zero. */
  count?: number;
};

/**
 * shadcn's segmented Tabs. Controlled only — the counter's tab state belongs
 * to the screen that owns the queue, not to the control drawing it.
 */
export function Tabs<T extends string>({
  items,
  value,
  onValueChange,
  className,
}: {
  items: TabItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}) {
  const scrollable = items.length > SCROLL_THRESHOLD;

  const strip = items.map((item) => {
    const active = item.value === value;
    return (
      <Pressable
        key={item.value}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        onPress={() => onValueChange(item.value)}
        className={cn(
          'h-touch flex-row items-center justify-center gap-1.5 rounded-md',
          scrollable ? 'px-4' : 'flex-1',
          // The selected segment is solid Medical Green, matching the rail:
          // one "you are here" colour across the whole counter.
          active && 'bg-primary',
        )}>
        <Text
          numberOfLines={1}
          className={cn(
            'text-body-md font-semibold',
            active ? 'text-primary-foreground' : 'text-muted-foreground',
          )}>
          {item.label}
        </Text>
        {item.count ? (
          <View
            className={cn(
              'min-w-5 items-center rounded-full px-1.5 py-0.5',
              active ? 'bg-primary-foreground/25' : 'bg-border',
            )}>
            <Text
              className={cn(
                'font-mono text-label-sm font-bold',
                active ? 'text-primary-foreground' : 'text-muted-foreground',
              )}>
              {item.count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  });

  if (scrollable) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className={cn('rounded-lg border border-border bg-muted', className)}
        contentContainerClassName="flex-row gap-1 p-1">
        {strip}
      </ScrollView>
    );
  }

  return <View className={cn('flex-row rounded-lg border border-border bg-muted p-1', className)}>{strip}</View>;
}
