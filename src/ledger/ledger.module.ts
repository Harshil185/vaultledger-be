import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';
import { LedgerController } from './ledger.controller.js';
import { IdempotencyService } from './idempotency.service.js';
import { MetricsService } from '../metrics/metrics.service.js';

@Module({
  controllers: [LedgerController],
  providers: [LedgerService, IdempotencyService, MetricsService],
  exports: [LedgerService],
})
export class LedgerModule {}
