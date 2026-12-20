import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { validTransaction, type Transaction } from '@/finance/transactionModel';
import type { Currency } from '@/onboarding/model';

type Ledger = {
  rows: Transaction[]; scope?: string; error?: string; busy: boolean;
  load: (profile: string, currency: Currency) => Promise<void>;
  add: (row: Transaction) => Promise<boolean>;
  change: (id: string, row?: Transaction) => Promise<boolean>;
  importRows: (rows: Transaction[]) => Promise<boolean>;
  removeBySourceFile: (sourceFile: string) => Promise<number>;
};
const scopeKey = (profile: string, currency: Currency) => 'nemo.transactions.v1.' + encodeURIComponent(profile.trim().toLowerCase()) + '.' + currency;
export async function readStoredTransactions(profile: string, currency: Currency): Promise<Transaction[]> {
  const scope = scopeKey(profile, currency);
  const raw = await AsyncStorage.getItem(scope);
  const data: unknown = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(data)) throw new Error('Invalid ledger');
  const rows = data.map(validTransaction);
  if (rows.some(row => !row || scopeKey(row.profileId, row.currency) !== scope)) throw new Error('Invalid ledger');
  return rows as Transaction[];
}
export function duplicate(a: Transaction, b: Transaction) {
  return a.id === b.id || (a.date === b.date && a.amountCents === b.amountCents &&
    a.description.trim().toLowerCase() === b.description.trim().toLowerCase() &&
    a.category.toLowerCase() === b.category.toLowerCase() && a.type === b.type);
}
let queue: Promise<void> = Promise.resolve();
export const useTransactionStore = create<Ledger>((set, get) => {
  async function save(transform: (rows: Transaction[], scope: string) => Transaction[] | undefined) {
    if (get().busy || !get().scope) return false;
    const scope = get().scope;
    set({ busy: true, error: undefined });
    let ok = false;
    const next = queue.then(async () => {
      if (!scope || get().scope !== scope) return;
      const rows = transform(get().rows, scope);
      if (!rows) { set({ error: 'Invalid or duplicate transaction. No changes were saved.' }); return; }
      await AsyncStorage.setItem(scope, JSON.stringify(rows));
      set({ rows }); ok = true;
    });
    queue = next.catch(() => {});
    try { await next; } catch { set({ error: 'Could not save transactions. Please retry.' }); }
    finally { set({ busy: false }); }
    return ok;
  }
  return {
    rows: [], busy: false,
    load: (profile, currency) => {
      const scope = scopeKey(profile, currency);
      const next = queue.then(async () => {
        if (get().scope === scope && !get().error) return;
        try {
          const raw = await AsyncStorage.getItem(scope);
          const data: unknown = raw ? JSON.parse(raw) : [];
          if (!Array.isArray(data)) throw Error('Invalid ledger');
          const rows = data.map(validTransaction);
          if (rows.some(x => !x || scopeKey(x.profileId, x.currency) !== scope)) throw Error('Invalid ledger');
          set({ scope, rows: rows as Transaction[], error: undefined });
        } catch { set({ scope: undefined, rows: [], error: 'Could not read transactions. Existing storage has been kept.' }); }
      });
      queue = next.catch(() => {});
      return next;
    },
    add: row => get().importRows([row]),
    importRows: input => save((rows, scope) => {
      const next = [...rows];
      for (const item of input) {
        const row = validTransaction(item);
        if (!row || scopeKey(row.profileId, row.currency) !== scope || next.some(x => duplicate(x, row))) return undefined;
        next.push(row);
      }
      return next;
    }),
    change: (id, input) => save((rows, scope) => {
      if (!rows.some(x => x.id === id)) return undefined;
      if (!input) return rows.filter(x => x.id !== id);
      const row = validTransaction(input);
      if (!row || row.id !== id || scopeKey(row.profileId, row.currency) !== scope ||
        rows.some(x => x.id !== id && duplicate(x, row))) return undefined;
      return rows.map(x => x.id === id ? row : x);
    }),
    removeBySourceFile: async (sourceFile) => {
      let removed = 0;
      const ok = await save((rows) => {
        const next = rows.filter(x => !(x.source === 'statement' && x.sourceFile === sourceFile));
        removed = rows.length - next.length;
        return removed > 0 ? next : undefined;
      });
      return ok ? removed : 0;
    },
  };
});
