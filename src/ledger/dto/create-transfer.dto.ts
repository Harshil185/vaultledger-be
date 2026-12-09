import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CreateTransferDto {
  @ApiProperty({ example: 'clx_from_account_id' })
  @IsString()
  fromAccountId!: string;

  @ApiProperty({ example: 'clx_to_account_id' })
  @IsString()
  toAccountId!: string;

  @ApiProperty({
    example: 50000,
    description: 'Amount in minor units (e.g., 50000 paise = 500.00 INR)',
  })
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountMinor!: number;

  @ApiPropertyOptional({ example: 'INR', default: 'INR' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  @ApiProperty({ example: 'Initial wallet top-up from Treasury' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  description!: string;

  @ApiPropertyOptional({ example: 'ORD-2026-001' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  reference?: string;
}