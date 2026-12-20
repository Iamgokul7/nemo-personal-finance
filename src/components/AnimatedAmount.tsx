import type { ComponentProps } from 'react';
import { CountText } from '@/motion';
import { AppText } from './AppText';

export function AnimatedAmount({ value, format, ...text }: Omit<ComponentProps<typeof AppText>, 'children'> & {
  value: number; format: (value: number) => string;
}) {
  return <CountText value={value} format={format}>{display =>
    <AppText {...text} accessibilityLabel={format(value)}>{display}</AppText>
  }</CountText>;
}
