import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountType } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateAccountDto {
  @ApiProperty({ example: 'TREASURY_INR', description: 'Unique uppercase account code' })
  @IsString()
  @Matches(/^[A-Z0-9_-]{3,40}$/, {
    message: 'code must be 3–40 uppercase letters, numbers, underscores, or hyphens',
  })
  code!: string;

  @ApiProperty({ example: 'System Treasury (INR)' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @ApiPropertyOptional({ example: 'INR', default: 'INR' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter ISO code like INR or USD' })
  currency?: string;

  @ApiPropertyOptional({ enum: AccountType, example: 'ASSET', default: 'LIABILITY' })
  @IsOptional()
  @IsEnum(AccountType)
  type?: AccountType;

  @ApiPropertyOptional({
    example: true,
    default: false,
    description: 'Set true only for system/treasury funding accounts that can go negative',
  })
  @IsOptional()
  @IsBoolean()
  allowNegative?: boolean;
}