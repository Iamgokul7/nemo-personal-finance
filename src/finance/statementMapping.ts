import { parseNonNegativeAmountCents } from './money';
import { validTransaction } from './transactionModel';
import { parseRows } from './statementCsv';
import type { Currency } from '@/onboarding/model';

export type Field = 'date' | 'description' | 'amount' | 'debit' | 'credit' | 'balance' | 'category' | 'type';
export const fields: Field[] = ['date', 'description', 'amount', 'debit', 'credit', 'balance', 'category', 'type'];
export type Mapping = Record<Field, number>;
export type DateOrder = 'iso' | 'dmy' | 'mdy';
export type ReviewRow = {
  id: string; date: string; description: string; category: string; amount: string;
  type: '' | 'expense' | 'income'; original: string;
};
function statementDate(value: string, order: DateOrder) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (order === 'iso') return '';
  const parts = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(value);
  if (!parts) return '';
  const month = order === 'dmy' ? parts[2] : parts[1];
  const day = order === 'dmy' ? parts[1] : parts[2];
  return parts[3] + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
}
const aliases: Record<Field, string[]> = {
  date: ['date', 'transaction date', 'posting date', 'value date'],
  description: ['description', 'narration', 'details', 'memo', 'particulars'],
  amount: ['amount', 'transaction amount'], debit: ['debit', 'withdrawal', 'withdrawals'],
  credit: ['credit', 'deposit', 'deposits'], balance: ['balance', 'closing balance'],
  category: ['category', 'classification'], type: ['type', 'transaction type'],
};
export function statementTable(text: string, pdf: boolean) {
  if (!pdf) return parseRows(text);
  // Only column-aligned text tables can be mapped reliably without bank-specific rules.
  return text.split(/\r?\n/).map(line => line.trim().split(/\s{2,}|\t+|\s*\|\s*/))
    .filter(row => row.length > 1);
}
export function detectMapping(header: string[]): Mapping {
  const normalized = header.map(x => x.trim().toLowerCase());
  return Object.fromEntries(fields.map(field => [field, normalized.findIndex(x => aliases[field].includes(x))])) as Mapping;
}
export function detectDateOrder(rows: string[][], dateCol: number): DateOrder {
  if (dateCol < 0) return 'iso';
  for (const cells of rows.slice(0, 12)) {
    const raw = (cells[dateCol] ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return 'iso';
    const parts = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(raw);
    if (parts) {
      if (Number(parts[1]) > 12) return 'dmy';
      if (Number(parts[2]) > 12) return 'mdy';
      return 'dmy';
    }
  }
  return 'iso';
}
export function inferCategory(description: string, categories: string[]): string {
  const pick = (name: string) => categories.find(c => c.toLowerCase() === name.toLowerCase());
  const d = description.toLowerCase();
  if (/\b(swiggy|zomato|coffee|cafe|food|lunch|dinner|breakfast|grocer|freshmart|bakery|pizza|burger|restaurant|starbucks|blue tokai)\b/.test(d)) {
    return pick('Food') ?? categories[0] ?? 'Other';
  }
  if (/\b(uber|ola|metro|petrol|diesel|fuel|cab|taxi|bus|train|flight|rapido|commute|parking|indianoil)\b/.test(d)) {
    return pick('Transport') ?? categories[0] ?? 'Other';
  }
  if (/\b(electric|bescom|water|gas|broadband|airtel|jio|wifi|internet|rent|bill|utility|mobile|recharge|insurance)\b/.test(d)) {
    return pick('Bills') ?? categories[0] ?? 'Other';
  }
  if (/\b(netflix|spotify|prime|hotstar|imax|movie|cinema|bookmyshow|concert|game|steam|youtube)\b/.test(d)) {
    return pick('Entertainment') ?? categories[0] ?? 'Other';
  }
  if (/\b(amazon|flipkart|myntra|ajio|zara|mall|store|shop|jacket|shoe|mouse|electronics|cloth)\b/.test(d)) {
    return pick('Shopping') ?? categories[0] ?? 'Other';
  }
  return pick('Other') ?? categories[categories.length - 1] ?? 'Other';
}
function statementAmount(value: string) {
  const trimmed = value.trim();
  // Accept plain decimals and correctly grouped thousands. Ambiguous formats require review.
  const normalized = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(trimmed) ? trimmed.replace(/,/g, '') : trimmed;
  return parseNonNegativeAmountCents(normalized);
}
export function mapStatement(rows: string[][], mapping: Mapping, columnCount: number,
  options: { dateOrder: DateOrder; defaultCategory: string; defaultType: '' | 'expense' | 'income'; categories?: string[] }) {
  const drafts: ReviewRow[] = [];
  for (const [index, cells] of rows.entries()) {
    const get = (field: Field) => mapping[field] < 0 ? '' : (cells[mapping[field]] ?? '').trim();
    const debit = statementAmount(get('debit'));
    const credit = statementAmount(get('credit'));
    const rawType = get('type').toLowerCase();
    const rawAmount = get('amount');
    const negative = rawAmount.startsWith('-');
    const ambiguous = !!((get('debit') && debit === undefined) || (get('credit') && credit === undefined) || (debit && credit));
    const amount = ambiguous ? undefined : debit || credit || statementAmount(negative ? rawAmount.slice(1) : rawAmount);
    const type: ReviewRow['type'] = ambiguous ? '' : debit ? 'expense' : credit ? 'income' :
      rawType === 'debit' || rawType === 'expense' ? 'expense' :
      rawType === 'credit' || rawType === 'income' ? 'income' : negative ? 'expense' : rawType ? '' : options.defaultType;
    const aligned = cells.length === columnCount;
    const desc = aligned ? get('description') : '';
    const explicitCat = aligned ? get('category') : '';
    const resolvedCat = explicitCat || options.defaultCategory || (desc && options.categories?.length ? inferCategory(desc, options.categories) : '');
    drafts.push({
      id: 'statement:' + Date.now() + ':' + index,
      date: aligned ? statementDate(get('date'), options.dateOrder) || get('date') : '',
      description: desc,
      category: resolvedCat,
      amount: aligned && amount !== undefined ? (amount / 100).toFixed(2) : '',
      type: aligned ? type : '', original: cells.join(' | ').slice(0, 240),
    });
  }
  return drafts;
}

export function reviewTransaction(row: ReviewRow, profileId: string, currency: Currency, filename: string, categories: string[]) {
  const category = categories.find(c => c.toLowerCase() === row.category.trim().toLowerCase());
  if (!category) return undefined;
  return validTransaction({ id: row.id, profileId, currency, date: row.date, description: row.description,
    category, amountCents: parseNonNegativeAmountCents(row.amount), type: row.type,
    source: 'statement', sourceFile: filename.slice(0, 120) });
}
