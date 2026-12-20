import { z } from 'zod';
import { currencies } from '@/onboarding/model';
import { maxEditableAmountCents } from './money';

export const transactionSchema = z.object({
  id: z.string().min(1), profileId: z.string().min(1), currency: z.enum(currencies),
  amountCents: z.number().int().positive().max(maxEditableAmountCents),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().trim().min(1).max(120), category: z.string().trim().min(1).max(60),
  type: z.enum(['expense', 'income']), source: z.enum(['manual', 'statement']),
  sourceFile: z.string().max(120).optional(),
});
export type Transaction = z.infer<typeof transactionSchema>;
export function validTransaction(value: unknown) {
  const parsed = transactionSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const date = new Date(parsed.data.date + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === parsed.data.date ? parsed.data : undefined;
}
// Statement adapters can produce candidates for review through the same validation boundary.
// No file is uploaded or parsed automatically.
export type StatementCandidate = { filename: string; rows: unknown[] };
export function reviewStatement(candidate: StatementCandidate) {
  return candidate.rows.map(validTransaction).filter((row): row is Transaction => !!row);
}
