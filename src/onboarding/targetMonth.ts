export type TargetMonth = Readonly<{ year: number; month: number }>;

export function parseTargetMonth(value: string): TargetMonth | undefined {
  const match = /^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(value.trim());
  if (!match) return undefined;
  return { year: Number(match[1]), month: Number(match[2]) };
}

export function getCurrentTargetMonth(now = new Date()): TargetMonth {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function compareTargetMonths(first: TargetMonth, second: TargetMonth) {
  return first.year === second.year ? first.month - second.month : first.year - second.year;
}

export function shiftTargetMonth(value: TargetMonth, offset: number): TargetMonth | undefined {
  if (!Number.isInteger(offset)) return undefined;
  const index = value.year * 12 + value.month - 1 + offset;
  const year = Math.floor(index / 12);
  const month = index - year * 12 + 1;
  return year >= 1000 && year <= 9999 ? { year, month } : undefined;
}

export function formatTargetMonth(value: TargetMonth) {
  return `${String(value.year).padStart(4, '0')}-${String(value.month).padStart(2, '0')}`;
}

export function formatTargetMonthLabel(value: TargetMonth) {
  return new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' })
    .format(new Date(value.year, value.month - 1, 1));
}

export function validateTargetMonth(value: string, now = new Date(), allowPast = false) {
  const parsed = parseTargetMonth(value);
  if (!parsed) return 'Choose a valid target month.';
  if (!allowPast && compareTargetMonths(parsed, getCurrentTargetMonth(now)) < 0) {
    return 'Choose this month or a future month.';
  }
}
