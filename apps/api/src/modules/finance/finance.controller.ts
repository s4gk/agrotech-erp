import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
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
import { UserRole } from '@agrotech/shared';
import { FinanceService } from './finance.service';
import { CreateMovementDto, UpdateMovementDto } from './dto/finance.dto';
import {
  PaginatedFinancialMovementDto,
  FinancialMovementResponseDto,
  MonthlyCashflowResponseDto,
  CategorySummaryItemDto,
} from './dto/responses/finance.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Finance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller({ path: 'finance', version: '1' })
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Get('movements')
  @ApiOperation({ summary: 'Listar movimientos financieros' })
  @ApiOkResponse({ type: PaginatedFinancialMovementDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('type') type?: 'INCOME' | 'EXPENSE',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('category') category?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.organizationId, {
      farmId,
      type,
      from,
      to,
      category,
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post('movements')
  @Roles(UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Crear movimiento financiero' })
  @ApiCreatedResponse({ type: FinancialMovementResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateMovementDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Patch('movements/:id')
  @Roles(UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Actualizar movimiento' })
  @ApiOkResponse({ type: FinancialMovementResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateMovementDto,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Delete('movements/:id')
  @Roles(UserRole.OWNER, UserRole.FOREMAN, UserRole.ACCOUNTANT)
  @ApiOperation({ summary: 'Eliminar movimiento' })
  @ApiOkResponse({ type: FinancialMovementResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }

  @Get('cashflow/:year')
  @ApiOperation({ summary: 'Flujo de caja mensual del año' })
  @ApiOkResponse({ type: MonthlyCashflowResponseDto })
  monthly(
    @Param('year') year: string,
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.monthlyCashflow(user.organizationId, +year, farmId);
  }

  @Get('categories/summary')
  @ApiOperation({ summary: 'Suma por categoría en un rango de fechas' })
  @ApiOkResponse({ type: CategorySummaryItemDto, isArray: true })
  categories(
    @CurrentUser() user: JwtPayload,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('farmId') farmId?: string,
  ) {
    return this.service.categorySummary(user.organizationId, { from, to, farmId });
  }
}
