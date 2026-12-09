import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiProperty, ApiQuery, ApiTags } from '@nestjs/swagger';
import { OutboxStatus } from '@prisma/client';
import { IsString, IsUrl, MinLength } from 'class-validator';
import * as crypto from 'crypto';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';

class CreateWebhookDto {
  @ApiProperty({ example: 'Settlement Notifier' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ example: 'http://localhost:4005/test-webhook' })
  @IsUrl({ require_tld: false })
  targetUrl!: string;
}

@ApiTags('Outbox & Webhooks')
@Controller()
export class OutboxController {
  constructor(private readonly prisma: PrismaService) {}

  @Post('api/webhooks')
  @ApiOperation({ summary: 'Register a webhook subscriber to receive signed outbox events' })
  async registerWebhook(@Body() dto: CreateWebhookDto) {
    const signingSecret = `vl_whsec_${crypto.randomBytes(16).toString('hex')}`;
    return this.prisma.webhookSubscription.create({
      data: { name: dto.name, targetUrl: dto.targetUrl, signingSecret },
    });
  }

  @Get('api/webhooks')
  @ApiOperation({ summary: 'List registered webhook subscribers (secrets masked)' })
  async listWebhooks() {
    const subs = await this.prisma.webhookSubscription.findMany({ orderBy: { createdAt: 'desc' } });
    return subs.map((s) => ({
      id: s.id,
      name: s.name,
      targetUrl: s.targetUrl,
      signingSecret: `${s.signingSecret.slice(0, 12)}...`,
      isActive: s.isActive,
    }));
  }

  @Get('api/outbox')
  @ApiOperation({ summary: 'Inspect Transactional Outbox events (PENDING, PUBLISHED, DEAD_LETTER)' })
  @ApiQuery({ name: 'status', required: false, enum: ['PENDING', 'PUBLISHED', 'DEAD_LETTER'] })
  listOutbox(@Query('status') status?: OutboxStatus) {
    return this.prisma.outboxEvent.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Post('test-webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Built-in test webhook receiver (pass ?fail=true to simulate outage)' })
  @ApiQuery({ name: 'fail', required: false, example: 'false' })
  testWebhook(@Query('fail') fail: string | undefined, @Res() res: Response) {
    if (fail === 'true') {
      return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ error: 'Simulated webhook outage' });
    }
    return res.status(HttpStatus.OK).json({ received: true, at: new Date().toISOString() });
  }
}