import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { SaleType } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { SalesService } from './sales.service';
import { CreateSaleDto } from './dto/sale.dto';
import {
  SaleResponseDto,
  PaginatedSaleResponseDto,
  ProfitabilityResponseDto,
} from './dto/responses/sale.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Sales')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'sales', version: '1' })
export class SalesController {
  constructor(private readonly service: SalesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar ventas (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedSaleResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('saleType') saleType?: SaleType,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('counterpartyId') counterpartyId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.organizationId, {
      farmId,
      saleType,
      from,
      to,
      counterpartyId,
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('profitability')
  @ApiOperation({ summary: 'KPIs de rentabilidad YTD' })
  @ApiOkResponse({ type: ProfitabilityResponseDto })
  profitability(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.profitability(user.organizationId, farmId);
  }

  @Post()
  @Roles(UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Registrar venta (genera movimiento financiero automático)' })
  @ApiCreatedResponse({ type: SaleResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateSaleDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de venta' })
  @ApiOkResponse({ type: SaleResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(id, user.organizationId);
  }

  @Delete(':id')
  @Roles(UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Eliminar venta' })
  @ApiOkResponse({ type: SaleResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }
}
