import { ApiProperty } from '@nestjs/swagger';
import { OutboxStatus, Prisma } from '@prisma/client';

export class WebhookSubscriptionResponseDataDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Settlement Notifier' })
  name!: string;

  @ApiProperty({ example: 'http://localhost:4005/test-webhook' })
  targetUrl!: string;

  @ApiProperty({
    description: 'Signing secret; keep it private and store it securely',
    example: 'vl_whsec_0123456789abcdef0123456789abcdef',
  })
  signingSecret!: string;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ type: Date })
  createdAt!: Date;
}

export class RegisterWebhookResponseDto {
  @ApiProperty({ example: 'Webhook registered successfully' })
  message!: string;

  @ApiProperty({ type: WebhookSubscriptionResponseDataDto })
  data!: WebhookSubscriptionResponseDataDto;
}

export class WebhookListItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Settlement Notifier' })
  name!: string;

  @ApiProperty({ example: 'http://localhost:4005/test-webhook' })
  targetUrl!: string;

  @ApiProperty({ example: 'vl_whsec_012...' })
  signingSecret!: string;

  @ApiProperty()
  isActive!: boolean;
}

export class ListWebhooksResponseDto {
  @ApiProperty({ example: 'Webhooks retrieved successfully' })
  message!: string;

  @ApiProperty({ type: [WebhookListItemDto] })
  data!: WebhookListItemDto[];
}

export class OutboxEventDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  aggregateId!: string;

  @ApiProperty({ example: 'transfer.settled' })
  eventType!: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  payload!: Prisma.JsonValue;

  @ApiProperty({ enum: OutboxStatus })
  status!: OutboxStatus;

  @ApiProperty()
  attempts!: number;

  @ApiProperty({ type: Date })
  nextAttemptAt!: Date;

  @ApiProperty({ nullable: true })
  lastError!: string | null;

  @ApiProperty({ type: Date, nullable: true })
  publishedAt!: Date | null;

  @ApiProperty({ type: Date })
  createdAt!: Date;
}

export class ListOutboxResponseDto {
  @ApiProperty({ example: 'Outbox events retrieved successfully' })
  message!: string;

  @ApiProperty({ type: [OutboxEventDto] })
  data!: OutboxEventDto[];
}

export class TestWebhookDataDto {
  @ApiProperty({ example: true })
  received!: boolean;

  @ApiProperty({ example: '2026-12-10T05:49:40.931Z' })
  at!: string;
}

export class TestWebhookResponseDto {
  @ApiProperty({ example: 'Webhook test received successfully' })
  message!: string;

  @ApiProperty({ type: TestWebhookDataDto })
  data!: TestWebhookDataDto;
}

export class TestWebhookFailureResponseDto {
  @ApiProperty({ example: 'Simulated webhook outage' })
  message!: string;

  @ApiProperty({ type: 'object', additionalProperties: true, example: {} })
  data!: Record<string, never>;
}
