import { ApiProperty } from '@nestjs/swagger';
import { JournalStatus } from '@prisma/client';

export class ExecuteTransferDataDto {
  @ApiProperty()
  journalEntryId!: string;

  @ApiProperty()
  idempotencyKey!: string;

  @ApiProperty({ enum: JournalStatus })
  status!: JournalStatus;

  @ApiProperty({
    description: 'Amount in minor currency units',
    example: 10000,
  })
  amountMinor!: number;

  @ApiProperty({ example: '100.00 INR' })
  amountFormatted!: string;

  @ApiProperty({
    description: 'Source balance in minor currency units',
    example: 40000,
  })
  fromBalanceMinor!: number;

  @ApiProperty({
    description: 'Destination balance in minor currency units',
    example: 60000,
  })
  toBalanceMinor!: number;

  @ApiProperty({ type: Date })
  createdAt!: Date;
}

export class ExecuteTransferResponseDto {
  @ApiProperty({ example: 'Transfer executed successfully' })
  message!: string;

  @ApiProperty({ type: ExecuteTransferDataDto })
  data!: ExecuteTransferDataDto;
}

export class ReverseTransferDataDto {
  @ApiProperty()
  originalJournalEntryId!: string;

  @ApiProperty()
  reversalJournalEntryId!: string;

  @ApiProperty({ enum: ['REVERSED'] })
  status!: string;

  @ApiProperty({
    description: 'Amount in minor currency units',
    example: 10000,
  })
  amountMinor!: number;
}

export class ReverseTransferResponseDto {
  @ApiProperty({ example: 'Transfer reversed successfully' })
  message!: string;

  @ApiProperty({ type: ReverseTransferDataDto })
  data!: ReverseTransferDataDto;
}
