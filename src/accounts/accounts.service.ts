import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { formatMinorUnits } from '../ledger/ledger.domain.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateAccountDto } from './dto/create-account.dto.js';

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateAccountDto) {
    const existing = await this.prisma.account.findUnique({ where: { code: dto.code } });
    if (existing) {
      throw new ConflictException(`Account with code "${dto.code}" already exists`);
    }

    const account = await this.prisma.account.create({
      data: {
        code: dto.code,
        name: dto.name,
        currency: dto.currency ?? 'INR',
        type: dto.type ?? 'LIABILITY',
        allowNegative: dto.allowNegative ?? false,
      },
    });

    return {
      ...account,
      balanceFormatted: formatMinorUnits(account.balanceMinor, account.currency),
    };
  }

  async findAll() {
    const accounts = await this.prisma.account.findMany({ orderBy: { createdAt: 'desc' } });
    return accounts.map((a) => ({
      ...a,
      balanceFormatted: formatMinorUnits(a.balanceMinor, a.currency),
    }));
  }

  async getStatement(accountId: string, limit = 30) {
    const account = await this.prisma.account.findUnique({ where: { id: accountId } });
    if (!account) {
      throw new NotFoundException(`Account "${accountId}" not found`);
    }

    const lines = await this.prisma.ledgerLine.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 100),
      include: {
        journalEntry: {
          select: { id: true, description: true, reference: true, status: true, createdAt: true },
        },
      },
    });

    return {
      account: {
        id: account.id,
        code: account.code,
        name: account.name,
        currency: account.currency,
        balanceMinor: account.balanceMinor,
        balanceFormatted: formatMinorUnits(account.balanceMinor, account.currency),
      },
      entriesCount: lines.length,
      lines,
    };
  }
}