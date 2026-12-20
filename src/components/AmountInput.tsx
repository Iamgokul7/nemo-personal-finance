import type { ComponentProps } from 'react';

import type { Currency } from '@/onboarding/model';
import { currencySymbol } from '@/utils/currency';
import { AppInput } from './AppInput';

export function AmountInput({ currency, label, ...props }: ComponentProps<typeof AppInput> & { currency: Currency }) {
  return (
    <AppInput
      inputMode="decimal"
      keyboardType="decimal-pad"
      placeholder="0.00"
      maxLength={20}
      {...props}
      label={`${label} (${currencySymbol(currency)})`}
      accessibilityLabel={`${label}, ${currency}`}
    />
  );
}
