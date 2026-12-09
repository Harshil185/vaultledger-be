import { EntryDirection } from '@prisma/client';

export interface ProposedLine {
  accountId: string;
  direction: EntryDirection;
  amountMinor: number;
}

/**
 * Enforces core double-entry accounting invariants:
 * 1. At least 2 lines
 * 2. Every amountMinor is a strictly positive integer (no floats, no zero/negative)
 * 3. Total DEBITs === Total CREDITs (zero-sum ledger)
 */
export function assertBalancedLines(lines: ProposedLine[]): void {
  if (lines.length < 2) {
    throw new Error('A journal entry must contain at least 2 ledger lines');
  }

  let debitSum = 0;
  let creditSum = 0;

  for (const line of lines) {
    if (!Number.isInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw new Error('amountMinor must be a strictly positive integer');
    }
    if (line.direction === 'DEBIT') {
      debitSum += line.amountMinor;
    } else {
      creditSum += line.amountMinor;
    }
  }

  if (debitSum !== creditSum) {
    throw new Error(`Unbalanced journal entry: debits (${debitSum}) !== credits (${creditSum})`);
  }
}

/**
 * Sorts account IDs in ascending lexicographical order before SELECT ... FOR UPDATE.
 * Guarantees concurrent opposite transfers (A->B and B->A) lock rows in identical order,
 * preventing PostgreSQL deadlocks.
 */
export function sortAccountIdsForLock(accountIds: string[]): string[] {
  return [...new Set(accountIds)].sort((a, b) => a.localeCompare(b));
}

export function formatMinorUnits(amountMinor: number, currency: string): string {
  return `${(amountMinor / 100).toFixed(2)} ${currency}`;
}