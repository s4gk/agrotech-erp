import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import {
  ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiCreatedResponse,
} from '@nestjs/swagger';
import { PaymentStatus, PurchaseStatus } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { PurchasesService } from './purchases.service';
import { CreatePurchaseDto, UpdatePurchaseDto } from './dto/purchase.dto';
import {
  PurchaseResponseDto,
  PaginatedPurchaseResponseDto,
  PurchaseSummaryResponseDto,
} from './dto/responses/purchase.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

const WRITE_ROLES = [UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT] as const;

@ApiTags('Purchases')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'purchases', version: '1' })
export class PurchasesController {
  constructor(private readonly service: PurchasesService) {}

  @Get('summary')
  @ApiOperation({ summary: 'KPIs de compras: total YTD, saldo por pagar y borradores' })
  @ApiOkResponse({ type: PurchaseSummaryResponseDto })
  summary(@CurrentUser() user: JwtPayload, @Query('farmId') farmId?: string) {
    return this.service.summary(user.organizationId, farmId);
  }

  @Get()
  @ApiOperation({ summary: 'Listar compras (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedPurchaseResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('counterpartyId') counterpartyId?: string,
    @Query('status') status?: PurchaseStatus,
    @Query('paymentStatus') paymentStatus?: PaymentStatus,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.organizationId, {
      farmId, counterpartyId, status, paymentStatus, from, to,
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post()
  @Roles(...WRITE_ROLES)
  @ApiOperation({ summary: 'Crear compra en borrador (sin efecto en inventario ni finanzas)' })
  @ApiCreatedResponse({ type: PurchaseResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreatePurchaseDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de compra' })
  @ApiOkResponse({ type: PurchaseResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(id, user.organizationId);
  }

  @Patch(':id')
  @Roles(...WRITE_ROLES)
  @ApiOperation({ summary: 'Editar compra (solo en borrador)' })
  @ApiOkResponse({ type: PurchaseResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdatePurchaseDto,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Post(':id/confirm')
  @Roles(...WRITE_ROLES)
  @ApiOperation({
    summary: 'Confirmar compra: entrada de inventario + egreso + cuenta por pagar (atómico)',
  })
  @ApiOkResponse({ type: PurchaseResponseDto })
  confirm(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.confirm(id, user.organizationId);
  }

  @Post(':id/cancel')
  @Roles(UserRole.OWNER, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Anular compra (revierte inventario y egreso si estaba confirmada)' })
  @ApiOkResponse({ type: PurchaseResponseDto })
  cancel(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.cancel(id, user.organizationId);
  }

  @Delete(':id')
  @Roles(...WRITE_ROLES)
  @ApiOperation({ summary: 'Borrar compra (solo borradores)' })
  @ApiOkResponse({ type: PurchaseResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }
}
