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
import { CounterpartyKind } from '@prisma/client';
import { CounterpartiesService } from './counterparties.service';
import {
  CreateCounterpartyDto,
  UpdateCounterpartyDto,
} from './dto/counterparty.dto';
import {
  CounterpartyResponseDto,
  CounterpartyWithSalesResponseDto,
  PaginatedCounterpartyResponseDto,
} from './dto/responses/counterparty.response';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Counterparties')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'counterparties', version: '1' })
export class CounterpartiesController {
  constructor(private readonly service: CounterpartiesService) {}

  @Get()
  @ApiOperation({ summary: 'Listar clientes/proveedores (sobre { data, meta })' })
  @ApiOkResponse({ type: PaginatedCounterpartyResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('kind') kind?: CounterpartyKind,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(user.organizationId, {
      kind,
      search,
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post()
  @ApiOperation({ summary: 'Crear cliente/proveedor' })
  @ApiCreatedResponse({ type: CounterpartyResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreateCounterpartyDto) {
    return this.service.create(user.organizationId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de contraparte (incluye historial reciente)' })
  @ApiOkResponse({ type: CounterpartyWithSalesResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(id, user.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar contraparte' })
  @ApiOkResponse({ type: CounterpartyResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateCounterpartyDto,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Dar de baja' })
  @ApiOkResponse({ type: CounterpartyResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.remove(id, user.organizationId);
  }
}
