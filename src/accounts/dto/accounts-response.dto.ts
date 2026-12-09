import { ApiProperty } from '@nestjs/swagger';
import { AccountType, EntryDirection, JournalStatus } from '@prisma/client';

export class AccountResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'TREASURY_INR' })
  code!: string;

  @ApiProperty({ example: 'System Treasury (INR)' })
  name!: string;

  @ApiProperty({ example: 'INR' })
  currency!: string;

  @ApiProperty({ enum: AccountType })
  type!: AccountType;

  @ApiProperty()
  allowNegative!: boolean;

  @ApiProperty({
    description: 'Balance in minor currency units',
    example: 10000,
  })
  balanceMinor!: number;

  @ApiProperty({ example: '₹100.00' })
  balanceFormatted!: string;

  @ApiProperty({ type: Date })
  createdAt!: Date;

  @ApiProperty({ type: Date })
  updatedAt!: Date;
}

export class CreateAccountResponseDto {
  @ApiProperty({ example: 'Account created successfully' })
  message!: string;

  @ApiProperty({ type: AccountResponseDto })
  data!: AccountResponseDto;
}

export class FindAllAccountsResponseDto {
  @ApiProperty({ example: 'Accounts retrieved successfully' })
  message!: string;

  @ApiProperty({ type: [AccountResponseDto] })
  data!: AccountResponseDto[];
}

export class AccountStatementAccountDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'TREASURY_INR' })
  code!: string;

  @ApiProperty({ example: 'System Treasury (INR)' })
  name!: string;

  @ApiProperty({ example: 'INR' })
  currency!: string;

  @ApiProperty({
    description: 'Balance in minor currency units',
    example: 10000,
  })
  balanceMinor!: number;

  @ApiProperty({ example: '₹100.00' })
  balanceFormatted!: string;
}

export class StatementJournalEntryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  description!: string;

  @ApiProperty({ nullable: true })
  reference!: string | null;

  @ApiProperty({ enum: JournalStatus })
  status!: JournalStatus;

  @ApiProperty({ type: Date })
  createdAt!: Date;
}

export class StatementLineDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  journalEntryId!: string;

  @ApiProperty()
  accountId!: string;

  @ApiProperty({ enum: EntryDirection })
  direction!: EntryDirection;

  @ApiProperty({
    description: 'Amount in minor currency units',
    example: 10000,
  })
  amountMinor!: number;

  @ApiProperty({ type: Date })
  createdAt!: Date;

  @ApiProperty({ type: StatementJournalEntryDto })
  journalEntry!: StatementJournalEntryDto;
}

export class AccountStatementDataDto {
  @ApiProperty({ type: AccountStatementAccountDto })
  account!: AccountStatementAccountDto;

  @ApiProperty({ example: 1 })
  entriesCount!: number;

  @ApiProperty({ type: [StatementLineDto] })
  lines!: StatementLineDto[];
}

export class AccountStatementResponseDto {
  @ApiProperty({ example: 'Account statement retrieved successfully' })
  message!: string;

  @ApiProperty({ type: AccountStatementDataDto })
  data!: AccountStatementDataDto;
}
