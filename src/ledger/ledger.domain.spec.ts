import { assertBalancedLines, sortAccountIdsForLock, formatMinorUnits } from "./ledger.domain.js";

describe('VaultLedger Double-Entry Domain Invariants', () => {
  it('accepts balanced positive integer debit and credit lines', () => {
    expect(() =>
      assertBalancedLines([
        { accountId: 'acc_a', direction: 'DEBIT', amountMinor: 50000 },
        { accountId: 'acc_b', direction: 'CREDIT', amountMinor: 50000 },
      ]),
    ).not.toThrow();
  });

  it('rejects unbalanced journal entries where debits !== credits', () => {
    expect(() =>
      assertBalancedLines([
        { accountId: 'acc_a', direction: 'DEBIT', amountMinor: 50000 },
        { accountId: 'acc_b', direction: 'CREDIT', amountMinor: 49999 },
      ]),
    ).toThrow(/Unbalanced journal entry/);
  });

  it('rejects floating-point or non-positive amounts', () => {
    expect(() =>
      assertBalancedLines([
        { accountId: 'acc_a', direction: 'DEBIT', amountMinor: 10.5 },
        { accountId: 'acc_b', direction: 'CREDIT', amountMinor: 10.5 },
      ]),
    ).toThrow(/strictly positive integer/);

    expect(() =>
      assertBalancedLines([
        { accountId: 'acc_a', direction: 'DEBIT', amountMinor: 0 },
        { accountId: 'acc_b', direction: 'CREDIT', amountMinor: 0 },
      ]),
    ).toThrow(/strictly positive integer/);
  });

  it('sorts account IDs deterministically so A->B and B->A lock in identical order', () => {
    expect(sortAccountIdsForLock(['acc_z', 'acc_a'])).toEqual(['acc_a', 'acc_z']);
    expect(sortAccountIdsForLock(['acc_a', 'acc_z'])).toEqual(['acc_a', 'acc_z']);
  });

  it('formats minor units cleanly into major currency strings', () => {
    expect(formatMinorUnits(10050, 'INR')).toBe('100.50 INR');
  });
});