import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';
import { LedgerController } from './ledger.controller.js';
import { IdempotencyService } from './idempotency.service.js';

@Module({
  controllers: [LedgerController],
  providers: [LedgerService, IdempotencyService],
  exports: [LedgerService],
})
export class LedgerModule {}
