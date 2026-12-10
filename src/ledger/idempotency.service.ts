import { ConflictException, Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

const CACHE_TTL_SEC = 86_400; // 24 hours
const LOCK_TTL_SEC = 30;

interface CachedIdempotency {
  requestHash: string;
  responseBody: Record<string, unknown>;
}

@Injectable()
export class IdempotencyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private hashPayload(payload: unknown): string {
    return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  async run<T extends Record<string, unknown>>(
    key: string,
    payload: unknown,
    operation: () => Promise<T>,
  ): Promise<T & { idempotentReplay: boolean }> {
    const requestHash = this.hashPayload(payload);
    const cacheKey = `vl:idem:res:${key}`;
    const lockKey = `vl:idem:lock:${key}`;

    // Layer 1: Fast Redis cache check
    const cachedRaw = await this.redis.get(cacheKey);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw) as CachedIdempotency;
      if (cached.requestHash !== requestHash) {
        throw new ConflictException('Idempotency-Key reused with a different request payload');
      }
      return { ...(cached.responseBody as T), idempotentReplay: true };
    }

    // Acquire short in-flight distributed lock to block simultaneous duplicate clicks
    const lockAcquired = await this.redis.set(lockKey, '1', 'EX', LOCK_TTL_SEC, 'NX');
    if (!lockAcquired) {
      throw new ConflictException('A transfer with this Idempotency-Key is already in progress');
    }

    try {
      // Layer 2: Durable PostgreSQL check (in case Redis evicted the cached receipt)
      const existing = await this.prisma.idempotencyRecord.findUnique({ where: { key } });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new ConflictException('Idempotency-Key reused with a different request payload');
        }
        const body = existing.responseBody as T;
        await this.redis.set(
          cacheKey,
          JSON.stringify({ requestHash, responseBody: body }),
          'EX',
          CACHE_TTL_SEC,
        );
        return { ...body, idempotentReplay: true };
      }

      // Execute the actual ACID transfer
      const result = await operation();

      // Persist durable receipt in PostgreSQL + warm Redis cache
      await this.prisma.idempotencyRecord.create({
        data: {
          key,
          requestHash,
          statusCode: 201,
          responseBody: result as unknown as Prisma.InputJsonValue,
        },
      });

      await this.redis.set(
        cacheKey,
        JSON.stringify({ requestHash, responseBody: result }),
        'EX',
        CACHE_TTL_SEC,
      );

      return { ...result, idempotentReplay: false };
    } finally {
      await this.redis.del(lockKey);
    }
  }
}