import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import {
  sortAccountIdsForLock,
  assertBalancedLines,
  formatMinorUnits,
} from './ledger.domain.js';
import { IdempotencyService } from './idempotency.service.js';
import { MetricsService } from '../metrics/metrics.service.js';

interface LockedAccountRow {
  id: string;
  code: string;
  currency: string;
  allowNegative: boolean;
  balanceMinor: number;
}

@Injectable()
export class LedgerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly metrics: MetricsService,
  ) {}

async executeTransfer(dto: CreateTransferDto, idempotencyKey?: string) {
    const currency = dto.currency ?? 'INR';
    const trimmedKey = idempotencyKey?.trim();

    try {
      const res = trimmedKey
        ? await this.idempotency.run(trimmedKey, dto, () =>
            this.executeTransferCore(dto, trimmedKey),
          )
        : {
            ...(await this.executeTransferCore(dto, `auto_${crypto.randomUUID()}`)),
            idempotentReplay: false,
          };

      this.metrics.incTransfer(res.idempotentReplay ? 'replayed' : 'settled', currency);
      return res;
    } catch (err) {
      this.metrics.incTransfer('failed', currency);
      throw err;
    }
  }

  async executeTransferCore(dto: CreateTransferDto, idempotencyKey?: string) {
    if (dto.fromAccountId === dto.toAccountId) {
      throw new BadRequestException(
        'fromAccountId and toAccountId must be different',
      );
    }

    const currency = dto.currency ?? 'INR';
    const finalKey = idempotencyKey?.trim() || `auto_${crypto.randomUUID()}`;
    const sortedIds = sortAccountIdsForLock([
      dto.fromAccountId,
      dto.toAccountId,
    ]);

    const lines = [
      {
        accountId: dto.fromAccountId,
        direction: 'DEBIT' as const,
        amountMinor: dto.amountMinor,
      },
      {
        accountId: dto.toAccountId,
        direction: 'CREDIT' as const,
        amountMinor: dto.amountMinor,
      },
    ];
    assertBalancedLines(lines);

    return this.prisma.$transaction(async (tx) => {
      // 1. Acquire deterministic row-level locks in ascending ID order (prevents deadlocks)
      const lockedRows = await tx.$queryRaw<LockedAccountRow[]>`
        SELECT id, code, currency, "allowNegative", "balanceMinor"
        FROM "Account"
        WHERE id IN (${Prisma.join(sortedIds)})
        ORDER BY id ASC
        FOR UPDATE
      `;

      const byId = new Map(lockedRows.map((r) => [r.id, r]));
      const fromAcc = byId.get(dto.fromAccountId);
      const toAcc = byId.get(dto.toAccountId);

      if (!fromAcc)
        throw new NotFoundException(
          `Source account "${dto.fromAccountId}" not found`,
        );
      if (!toAcc)
        throw new NotFoundException(
          `Destination account "${dto.toAccountId}" not found`,
        );

      if (fromAcc.currency !== currency || toAcc.currency !== currency) {
        throw new BadRequestException(
          `Currency mismatch: transfer is ${currency}, accounts are ${fromAcc.currency}/${toAcc.currency}`,
        );
      }

      if (!fromAcc.allowNegative && fromAcc.balanceMinor < dto.amountMinor) {
        throw new UnprocessableEntityException(
          `Insufficient funds in ${fromAcc.code}: available ${formatMinorUnits(fromAcc.balanceMinor, currency)}`,
        );
      }

      // 2. Write immutable JournalEntry + 2 balanced LedgerLines
      const journal = await tx.journalEntry.create({
        data: {
          idempotencyKey: finalKey,
          reference: dto.reference,
          description: dto.description,
          currency,
          status: 'POSTED',
          lines: { create: lines },
        },
        include: { lines: true },
      });

      // 3. Update account balances atomically inside the same lock
      const updatedFrom = await tx.account.update({
        where: { id: fromAcc.id },
        data: { balanceMinor: { decrement: dto.amountMinor } },
      });

      const updatedTo = await tx.account.update({
        where: { id: toAcc.id },
        data: { balanceMinor: { increment: dto.amountMinor } },
      });

      // 4. Transactional Outbox Pattern: persist domain event in the SAME SQL transaction
      await tx.outboxEvent.create({
        data: {
          aggregateId: journal.id,
          eventType: 'transfer.settled',
          payload: {
            journalEntryId: journal.id,
            idempotencyKey: finalKey,
            fromAccountCode: fromAcc.code,
            toAccountCode: toAcc.code,
            amountMinor: dto.amountMinor,
            currency,
            reference: dto.reference ?? null,
          },
        },
      });

      return {
        journalEntryId: journal.id,
        idempotencyKey: finalKey,
        status: journal.status,
        amountMinor: dto.amountMinor,
        amountFormatted: formatMinorUnits(dto.amountMinor, currency),
        fromBalanceMinor: updatedFrom.balanceMinor,
        toBalanceMinor: updatedTo.balanceMinor,
        createdAt: journal.createdAt,
      };
    });
  }

  async reverseTransfer(journalEntryId: string, reason = 'Manual reversal') {
    return this.prisma.$transaction(async (tx) => {
      const original = await tx.journalEntry.findUnique({
        where: { id: journalEntryId },
        include: { lines: true },
      });

      if (!original) {
        throw new NotFoundException(
          `JournalEntry "${journalEntryId}" not found`,
        );
      }
      if (original.status === 'REVERSED') {
        throw new ConflictException(
          `JournalEntry "${journalEntryId}" is already reversed`,
        );
      }

      const debitLine = original.lines.find((l) => l.direction === 'DEBIT')!;
      const creditLine = original.lines.find((l) => l.direction === 'CREDIT')!;
      const sortedIds = sortAccountIdsForLock([
        debitLine.accountId,
        creditLine.accountId,
      ]);

      // Lock accounts in deterministic ascending order
      await tx.$queryRaw`
        SELECT id FROM "Account"
        WHERE id IN (${Prisma.join(sortedIds)})
        ORDER BY id ASC
        FOR UPDATE
      `;

      // Compensating entry: swap DEBIT <-> CREDIT (never mutate/delete history)
      const reversalLines = [
        {
          accountId: creditLine.accountId,
          direction: 'DEBIT' as const,
          amountMinor: creditLine.amountMinor,
        },
        {
          accountId: debitLine.accountId,
          direction: 'CREDIT' as const,
          amountMinor: debitLine.amountMinor,
        },
      ];
      assertBalancedLines(reversalLines);

      const reversal = await tx.journalEntry.create({
        data: {
          idempotencyKey: `rev_${original.id}`,
          reference: original.reference,
          description: `Reversal of ${original.id}: ${reason}`,
          currency: original.currency,
          status: 'POSTED',
          lines: { create: reversalLines },
        },
      });

      await tx.journalEntry.update({
        where: { id: original.id },
        data: { status: 'REVERSED', reversedById: reversal.id },
      });

      await tx.account.update({
        where: { id: creditLine.accountId },
        data: { balanceMinor: { decrement: creditLine.amountMinor } },
      });

      await tx.account.update({
        where: { id: debitLine.accountId },
        data: { balanceMinor: { increment: debitLine.amountMinor } },
      });

      await tx.outboxEvent.create({
        data: {
          aggregateId: reversal.id,
          eventType: 'transfer.reversed',
          payload: {
            originalJournalEntryId: original.id,
            reversalJournalEntryId: reversal.id,
            amountMinor: debitLine.amountMinor,
            currency: original.currency,
            reason,
          },
        },
      });

      this.metrics.incTransfer('reversed', original.currency);

      return {
        originalJournalEntryId: original.id,
        reversalJournalEntryId: reversal.id,
        status: 'REVERSED',
        amountMinor: debitLine.amountMinor,
      };
    });
  }

  async getTrialBalance() {
    const [lineSums, accountSum, journalCount, accountCount, outboxCounts] =
      await Promise.all([
        this.prisma.ledgerLine.groupBy({
          by: ['direction'],
          _sum: { amountMinor: true },
        }),
        this.prisma.account.aggregate({
          _sum: { balanceMinor: true },
        }),
        this.prisma.journalEntry.count(),
        this.prisma.account.count(),
        this.prisma.outboxEvent.groupBy({
          by: ['status'],
          _count: { id: true },
        }),
      ]);

    const totalDebitsMinor =
      lineSums.find((r) => r.direction === 'DEBIT')?._sum.amountMinor ?? 0;
    const totalCreditsMinor =
      lineSums.find((r) => r.direction === 'CREDIT')?._sum.amountMinor ?? 0;
    const ledgerDriftMinor = totalDebitsMinor - totalCreditsMinor;
    const sumOfAccountBalancesMinor = accountSum._sum.balanceMinor ?? 0;

    const isBalanced =
      ledgerDriftMinor === 0 && sumOfAccountBalancesMinor === 0;

    const outboxSummary: Record<string, number> = {
      PENDING: 0,
      PUBLISHED: 0,
      DEAD_LETTER: 0,
    };
    for (const row of outboxCounts) {
      outboxSummary[row.status] = row._count.id;
    }

    return {
      integrityStatus: isBalanced ? 'BALANCED' : 'DRIFT_DETECTED',
      totalDebitsMinor,
      totalCreditsMinor,
      ledgerDriftMinor,
      sumOfAccountBalancesMinor,
      journalEntriesCount: journalCount,
      accountsCount: accountCount,
      outboxSummary,
      checkedAt: new Date().toISOString(),
    };
  }
}
