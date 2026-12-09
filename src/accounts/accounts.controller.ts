import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { AccountsService } from './accounts.service.js';
import {
  AccountStatementResponseDto,
  CreateAccountResponseDto,
  FindAllAccountsResponseDto,
} from './dto/accounts-response.dto.js';
import { CreateAccountDto } from './dto/create-account.dto.js';

@ApiTags('Accounts & Statements')
@Controller('api/accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a ledger account (balances stored in integer minor units)',
  })
  @ApiCreatedResponse({ type: CreateAccountResponseDto })
  async create(
    @Body() dto: CreateAccountDto,
  ): Promise<CreateAccountResponseDto> {
    return {
      message: 'Account created successfully',
      data: await this.accountsService.create(dto),
    };
  }

  @Get()
  @ApiOperation({
    summary:
      'List all ledger accounts with exact minor-unit and formatted balances',
  })
  @ApiOkResponse({ type: FindAllAccountsResponseDto })
  async findAll(): Promise<FindAllAccountsResponseDto> {
    return {
      message: 'Accounts retrieved successfully',
      data: await this.accountsService.findAll(),
    };
  }

  @Get(':accountId/statement')
  @ApiOperation({
    summary:
      'Get an account statement with immutable double-entry ledger lines',
  })
  @ApiQuery({ name: 'limit', required: false, example: 30 })
  @ApiOkResponse({ type: AccountStatementResponseDto })
  async getStatement(
    @Param('accountId') accountId: string,
    @Query('limit') limit?: string,
  ): Promise<AccountStatementResponseDto> {
    return {
      message: 'Account statement retrieved successfully',
      data: await this.accountsService.getStatement(
        accountId,
        Number(limit) || 30,
      ),
    };
  }
}
