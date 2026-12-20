// Keep the math in minor units so decimal amounts reconcile with the displayed balance.
export function calculateMonthlyBalance(incomeCents: number, fixedCents: number, variableCents: number) {
  const totalExpenses = fixedCents + variableCents;
  return { totalExpenses, remainingBalance: incomeCents - totalExpenses };
}
