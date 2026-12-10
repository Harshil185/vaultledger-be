import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { OutboxStatus } from '@prisma/client';
import { IsString, IsUrl, MinLength } from 'class-validator';
import * as crypto from 'crypto';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ListOutboxResponseDto,
  ListWebhooksResponseDto,
  RegisterWebhookResponseDto,
  TestWebhookFailureResponseDto,
  TestWebhookResponseDto,
} from './dto/outbox-response.dto.js';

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
  @ApiOperation({
    summary: 'Register a webhook subscriber to receive signed outbox events',
  })
  @ApiCreatedResponse({ type: RegisterWebhookResponseDto })
  async registerWebhook(
    @Body() dto: CreateWebhookDto,
  ): Promise<RegisterWebhookResponseDto> {
    const signingSecret = `vl_whsec_${crypto.randomBytes(16).toString('hex')}`;
    return {
      message: 'Webhook registered successfully',
      data: await this.prisma.webhookSubscription.create({
        data: { name: dto.name, targetUrl: dto.targetUrl, signingSecret },
      }),
    };
  }

  @Get('api/webhooks')
  @ApiOperation({
    summary: 'List registered webhook subscribers (secrets masked)',
  })
  @ApiOkResponse({ type: ListWebhooksResponseDto })
  async listWebhooks(): Promise<ListWebhooksResponseDto> {
    const subs = await this.prisma.webhookSubscription.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return {
      message: 'Webhooks retrieved successfully',
      data: subs.map((s) => ({
        id: s.id,
        name: s.name,
        targetUrl: s.targetUrl,
        signingSecret: `${s.signingSecret.slice(0, 12)}...`,
        isActive: s.isActive,
      })),
    };
  }

  @Get('api/outbox')
  @ApiOperation({
    summary:
      'Inspect Transactional Outbox events (PENDING, PUBLISHED, DEAD_LETTER)',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['PENDING', 'PUBLISHED', 'DEAD_LETTER'],
  })
  @ApiOkResponse({ type: ListOutboxResponseDto })
  async listOutbox(
    @Query('status') status?: OutboxStatus,
  ): Promise<ListOutboxResponseDto> {
    return {
      message: 'Outbox events retrieved successfully',
      data: await this.prisma.outboxEvent.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    };
  }

  @Post('test-webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Built-in test webhook receiver (pass ?fail=true to simulate outage)',
  })
  @ApiQuery({ name: 'fail', required: false, example: 'false' })
  @ApiOkResponse({ type: TestWebhookResponseDto })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    type: TestWebhookFailureResponseDto,
  })
  testWebhook(@Query('fail') fail: string | undefined, @Res() res: Response) {
    if (fail === 'true') {
      return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
        message: 'Simulated webhook outage',
        data: {},
      });
    }
    return res.status(HttpStatus.OK).json({
      message: 'Webhook test received successfully',
      data: { received: true, at: new Date().toISOString() },
    });
  }
}
