import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { PaymentDirection } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { ReceivablesService } from './receivables.service';
import { CreatePaymentDto } from './dto/receivable.dto';
import {
  PaymentResponseDto,
  PaginatedPaymentResponseDto,
  AgingResponseDto,
  StatementResponseDto,
  ReceivablesSummaryResponseDto,
} from './dto/responses/receivable.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Receivables')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'receivables', version: '1' })
export class ReceivablesController {
  constructor(private readonly service: ReceivablesService) {}

  @Get('summary')
  @ApiOperation({ summary: 'KPIs de cartera: por cobrar, por pagar y capital de trabajo' })
  @ApiOkResponse({ type: ReceivablesSummaryResponseDto })
  summary(@CurrentUser() user: JwtPayload, @Query('farmId') farmId?: string) {
    return this.service.summary(user.organizationId, farmId);
  }

  @Get('aging')
  @ApiOperation({ summary: 'Cartera por edades (0/1-30/31-60/61-90/+90) agrupada por tercero' })
  @ApiOkResponse({ type: AgingResponseDto })
  aging(
    @CurrentUser() user: JwtPayload,
    @Query('direction') direction?: PaymentDirection,
    @Query('asOf') asOf?: string,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.aging(user.organizationId, { direction, asOf, farmId });
  }

  @Get('statement/:counterpartyId')
  @ApiOperation({ summary: 'Estado de cuenta de un tercero' })
  @ApiOkResponse({ type: StatementResponseDto })
  statement(@CurrentUser() user: JwtPayload, @Param('counterpartyId') counterpartyId: string) {
    return this.service.statement(user.organizationId, counterpartyId);
  }

  @Get('payments')
  @ApiOperation({ summary: 'Listar abonos (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedPaymentResponseDto })
  listPayments(
    @CurrentUser() user: JwtPayload,
    @Query('direction') direction?: PaymentDirection,
    @Query('counterpartyId') counterpartyId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listPayments(user.organizationId, {
      direction,
      counterpartyId,
      from,
      to,
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post('payments')
  @Roles(UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT)
  @ApiOperation({
    summary: 'Registrar abono (cruce explícito o aplicación automática FIFO)',
  })
  @ApiCreatedResponse({ type: PaymentResponseDto })
  createPayment(@CurrentUser() user: JwtPayload, @Body() dto: CreatePaymentDto) {
    return this.service.createPayment(user.organizationId, dto);
  }
}
