import type { Currency } from '../onboarding/model';

const locales: Record<Currency, string> = {
  INR: 'en-IN', USD: 'en-US', EUR: 'en-IE', GBP: 'en-GB', AED: 'en-AE',
};

function formatter(currency: Currency) {
  return new Intl.NumberFormat(locales[currency], { style: 'currency', currency });
}

export function formatCurrency(amount: number, currency: Currency) {
  return formatter(currency).format(amount);
}

export function currencySymbol(currency: Currency) {
  return formatter(currency).formatToParts(0).find(({ type }) => type === 'currency')?.value ?? currency;
}

export function formatGoalMonth(month: string) {
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T00:00:00Z`));
}
