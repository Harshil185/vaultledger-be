import { Injectable } from '@nestjs/common';
import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class MetricsService {
  private readonly registry = new Registry();
  private readonly httpDuration: Histogram<string>;
  private readonly transfersTotal: Counter<string>;
  private readonly outboxPendingGauge: Gauge<string>;

  constructor(private readonly prisma: PrismaService) {
    collectDefaultMetrics({ register: this.registry, prefix: 'vaultledger_' });

    this.httpDuration = new Histogram({
      name: 'vaultledger_http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
      registers: [this.registry],
    });

    this.transfersTotal = new Counter({
      name: 'vaultledger_transfers_total',
      help: 'Total ledger transfers by outcome and currency',
      labelNames: ['status', 'currency'],
      registers: [this.registry],
    });

    this.outboxPendingGauge = new Gauge({
      name: 'vaultledger_outbox_pending',
      help: 'Current number of PENDING outbox events awaiting webhook dispatch',
      registers: [this.registry],
    });
  }

  observeHttpDuration(
    method: string,
    route: string,
    statusCode: number,
    durationSec: number,
  ) {
    this.httpDuration.observe(
      { method, route, status_code: String(statusCode) },
      durationSec,
    );
  }

  incTransfer(
    status: 'settled' | 'replayed' | 'reversed' | 'failed',
    currency = 'INR',
  ) {
    this.transfersTotal.inc({ status, currency });
  }

  async renderMetrics(): Promise<{ contentType: string; body: string }> {
    const pendingCount = await this.prisma.outboxEvent.count({
      where: { status: 'PENDING' },
    });
    this.outboxPendingGauge.set(pendingCount);

    return {
      contentType: this.registry.contentType,
      body: await this.registry.metrics(),
    };
  }
}
