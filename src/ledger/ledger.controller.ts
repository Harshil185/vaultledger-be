import { Body, Controller, Headers, Param, Post, Get } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CreateTransferDto } from './dto/create-transfer.dto.js';
import {
  ExecuteTransferResponseDto,
  ReverseTransferResponseDto,
} from './dto/ledger-response.dto.js';
import { LedgerService } from './ledger.service.js';

@ApiTags('Double-Entry Transfers')
@Controller('api/transfers')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Post()
  @ApiOperation({
    summary:
      'Execute an ACID double-entry transfer with deadlock-free SELECT FOR UPDATE locking',
  })
  @ApiHeader({
    name: 'idempotency-key',
    required: false,
    description: 'Unique key to prevent duplicate charges on network retries',
  })
  @ApiCreatedResponse({ type: ExecuteTransferResponseDto })
  async createTransfer(
    @Body() dto: CreateTransferDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<ExecuteTransferResponseDto> {
    return {
      message: 'Transfer executed successfully',
      data: await this.ledgerService.executeTransfer(dto, idempotencyKey),
    };
  }

  @Get('trial-balance')
  @ApiOperation({
    summary:
      'Verify global double-entry integrity (Total Debits === Total Credits, zero balance drift)',
  })
  getTrialBalance() {
    return this.ledgerService.getTrialBalance();
  }

  @Post(':journalEntryId/reverse')
  @ApiOperation({
    summary:
      'Reverse a settled transfer via an immutable compensating counter-entry',
  })
  @ApiCreatedResponse({ type: ReverseTransferResponseDto })
  async reverseTransfer(
    @Param('journalEntryId') journalEntryId: string,
  ): Promise<ReverseTransferResponseDto> {
    return {
      message: 'Transfer reversed successfully',
      data: await this.ledgerService.reverseTransfer(journalEntryId),
    };
  }
}
