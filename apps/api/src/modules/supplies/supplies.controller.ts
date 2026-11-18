import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import { SuppliesService } from './supplies.service';
import {
  CreateSupplyDto,
  UpdateSupplyDto,
  CreateTransactionDto,
  SetSupplyImageDto,
} from './dto/supply.dto';
import { FileAccessGuard } from '../peritajes/guards/file-access.guard';
import { Public } from '../../common/decorators/public.decorator';
import {
  SupplyResponseDto,
  SupplyWithTransactionsResponseDto,
  SupplySummaryResponseDto,
  SupplyTransactionResponseDto,
  PaginatedSupplyResponseDto,
} from './dto/responses/supply.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Supplies')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'supplies', version: '1' })
export class SuppliesController {
  constructor(private readonly service: SuppliesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar insumos (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedSupplyResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('category') category?: string,
    @Query('lowStock') lowStock?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.organizationId, {
      category,
      lowStock: lowStock === 'true',
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('summary')
  @ApiOperation({ summary: 'Resumen de inventario (KPIs y alertas)' })
  @ApiOkResponse({ type: SupplySummaryResponseDto })
  summary(@CurrentUser() user: JwtPayload) {
    return this.service.summary(user.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Crear insumo' })
  @ApiCreatedResponse({ type: SupplyResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateSupplyDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de insumo' })
  @ApiOkResponse({ type: SupplyWithTransactionsResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.detail(id, user.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar insumo' })
  @ApiOkResponse({ type: SupplyResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateSupplyDto,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja insumo' })
  @ApiOkResponse({ type: SupplyResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }

  @Post('transactions')
  @ApiOperation({ summary: 'Registrar entrada/salida de insumo' })
  @ApiCreatedResponse({ type: SupplyTransactionResponseDto })
  addTransaction(@CurrentUser() user: JwtPayload, @Body() dto: CreateTransactionDto) {
    return this.service.addTransaction(user.organizationId, dto);
  }

  @Post(':id/image')
  @ApiOperation({ summary: 'Subir/reemplazar la foto del insumo (data URL base64)' })
  @ApiOkResponse({ type: SupplyResponseDto })
  setImage(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: SetSupplyImageDto,
  ) {
    return this.service.setImage(id, user.organizationId, dto.dataUrl);
  }

  @Delete(':id/image')
  @ApiOperation({ summary: 'Quitar la foto del insumo' })
  @ApiOkResponse({ type: SupplyResponseDto })
  removeImage(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.removeImage(id, user.organizationId);
  }

  /** Foto del insumo con aislamiento por tenant; autentica por cookie para servir <img>. */
  @Public()
  @UseGuards(FileAccessGuard)
  @Get(':id/image/:filename')
  @ApiOperation({ summary: 'Descargar la foto de un insumo (aislado por organización)' })
  async image(
    @Param('id') id: string,
    @Param('filename') filename: string,
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
  ) {
    const filePath = await this.service.resolveImage(id, user.organizationId, filename);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(filePath);
  }
}
