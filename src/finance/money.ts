export const maxEditableAmountCents = 99_999_999_999_999;

export function parseNonNegativeAmountCents(value: string): number | undefined {
  const text = value.trim();
  if (!/^(?:\d{1,12}(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(text)) return undefined;
  const [whole, fraction = ''] = text.split(/[.,]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
