import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service.js';

interface ClaimedOutboxRow {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  attempts: number;
}

const MAX_ATTEMPTS = 3;

@Injectable()
export class OutboxWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.timer = setInterval(() => {
      void this.pollAndDispatch();
    }, 5000);
    this.logger.log('Transactional Outbox relay worker started (5s interval, SKIP LOCKED)');
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private signPayload(secret: string, rawBody: string): string {
    return crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  }

  async pollAndDispatch(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const subscriptions = await this.prisma.webhookSubscription.findMany({
        where: { isActive: true },
      });

      // Horizontally safe batch claim using PostgreSQL FOR UPDATE SKIP LOCKED
      const events = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<ClaimedOutboxRow[]>`
          SELECT id, "aggregateId", "eventType", payload, attempts
          FROM "OutboxEvent"
          WHERE status = 'PENDING' AND "nextAttemptAt" <= NOW()
          ORDER BY "createdAt" ASC
          LIMIT 10
          FOR UPDATE SKIP LOCKED
        `;
        return rows;
      });

      for (const evt of events) {
        if (subscriptions.length === 0) {
          // No active webhook subscribers — mark cleanly published
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: { status: 'PUBLISHED', publishedAt: new Date() },
          });
          continue;
        }

        const rawBody = JSON.stringify({
          eventId: evt.id,
          eventType: evt.eventType,
          data: evt.payload,
        });

        let deliveryError: string | null = null;

        for (const sub of subscriptions) {
          try {
            const res = await fetch(sub.targetUrl, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'x-vaultledger-event': evt.eventType,
                'x-vaultledger-signature': this.signPayload(sub.signingSecret, rawBody),
              },
              body: rawBody,
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) {
              deliveryError = `Subscriber ${sub.name} returned HTTP ${res.status}`;
              break;
            }
          } catch (err: unknown) {
            deliveryError = err instanceof Error ? err.message : 'Network error';
            break;
          }
        }

        const nextAttempts = evt.attempts + 1;

        if (!deliveryError) {
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              status: 'PUBLISHED',
              attempts: nextAttempts,
              publishedAt: new Date(),
              lastError: null,
            },
          });
          this.logger.log(`Published outbox event ${evt.eventType} (${evt.id})`);
        } else if (nextAttempts >= MAX_ATTEMPTS) {
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              status: 'DEAD_LETTER',
              attempts: nextAttempts,
              lastError: deliveryError,
            },
          });
          this.logger.warn(`Outbox event ${evt.id} moved to DEAD_LETTER: ${deliveryError}`);
        } else {
          const backoffMs = Math.pow(2, nextAttempts) * 5_000;
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              attempts: nextAttempts,
              nextAttemptAt: new Date(Date.now() + backoffMs),
              lastError: deliveryError,
            },
          });
          this.logger.warn(`Retry scheduled for outbox event ${evt.id} in ${backoffMs / 1000}s`);
        }
      }
    } catch (err) {
      this.logger.error('Outbox relay worker tick error', err);
    } finally {
      this.isProcessing = false;
    }
  }
}