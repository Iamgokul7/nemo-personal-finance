import { parseNonNegativeAmountCents } from './money';
import { validTransaction, type Transaction } from './transactionModel';
import type { Currency } from '@/onboarding/model';

// Strict CSV with a header row. Quoted fields and escaped quotes are supported.
export function parseRows(text: string): string[][] | undefined {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false, closed = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === '"' && !cell && !closed) quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; closed = false; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && input[i + 1] === '\n') i++;
      row.push(cell); if (row.some(x => x.trim())) rows.push(row);
      row = []; cell = ''; closed = false;
    } else if (closed || c === '"') return undefined;
    else cell += c;
  }
  if (quoted) return undefined;
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows;
}
export function parseStatement(text: string, profileId: string, currency: Currency, filename: string) {
  const rows = parseRows(text);
  if (!rows?.length) return { error: 'The CSV is empty or has invalid quoting.', transactions: [] as Transaction[], rejected: 0 };
  const header = rows[0].map(x => x.trim().toLowerCase());
  const required = ['date', 'amount', 'description', 'category', 'type'];
  if (!required.every(x => header.includes(x)) || new Set(header).size !== header.length)
    return { error: 'CSV needs date, amount, description, category and type headers.', transactions: [] as Transaction[], rejected: 0 };
  const transactions: Transaction[] = []; let rejected = 0;
  for (const [i, cells] of rows.slice(1).entries()) {
    const get = (key: string) => (cells[header.indexOf(key)] ?? '').trim();
    const row = validTransaction({ id: 'statement:' + Date.now() + ':' + i, profileId, currency,
      date: get('date'), amountCents: parseNonNegativeAmountCents(get('amount')),
      description: get('description'), category: get('category'), type: get('type').toLowerCase(),
      source: 'statement', sourceFile: filename.slice(0, 120) });
    if (!row || cells.length !== header.length) rejected++; else transactions.push(row);
  }
  return { transactions, rejected, error: undefined };
}
