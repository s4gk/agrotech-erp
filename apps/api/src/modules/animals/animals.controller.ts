import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { AnimalResponseDto, AnimalListResponseDto } from './dto/responses/animal.response';
import { AnimalsService } from './animals.service';
import { CreateAnimalDto } from './dto/create-animal.dto';
import { QueryAnimalsDto } from './dto/query-animals.dto';
import { TransferAnimalsDto, TransferOneAnimalDto } from './dto/transfer-animals.dto';
import { ExitAnimalDto } from './dto/exit-animal.dto';
import { ImportAnimalsDto } from './dto/import-animals.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

@ApiTags('Animals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'farms/:farmId/animals', version: '1' })
export class AnimalsController {
  constructor(private readonly service: AnimalsService) {}

  @Post()
  @ApiOperation({ summary: 'Registrar animal' })
  @ApiCreatedResponse({ type: AnimalResponseDto })
  create(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreateAnimalDto,
  ) {
    return this.service.create(farmId, user.organizationId, dto);
  }

  @Get()
  @ApiOperation({ summary: 'Listar animales de la finca (paginado, filtrable)' })
  @ApiOkResponse({ type: AnimalListResponseDto })
  findAll(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Query() query: QueryAnimalsDto,
  ) {
    return this.service.findAll(farmId, user.organizationId, query);
  }

  @Post('import')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Importar hato desde CSV/XLSX. Sin confirm: solo devuelve el resumen.',
  })
  @ApiOkResponse({ description: 'Resumen fila por fila (y creados, si vino confirm)' })
  import(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ImportAnimalsDto,
  ) {
    return this.service.importFromFile(farmId, user.organizationId, dto, user.sub);
  }

  @Post('transfer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Trasladar animales a un potrero (uno o muchos de golpe)' })
  @ApiOkResponse({ description: 'Cuántos se movieron y cuántos ya estaban ahí' })
  transfer(
    @Param('farmId') farmId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: TransferAnimalsDto,
  ) {
    return this.service.transfer(farmId, user.organizationId, dto, user.sub);
  }

  @Post(':id/transfer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Trasladar un animal a un potrero' })
  @ApiOkResponse({ description: 'Resultado del traslado' })
  transferOne(
    @Param('farmId') farmId: string,
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: TransferOneAnimalDto,
  ) {
    return this.service.transfer(
      farmId,
      user.organizationId,
      { ...dto, animalIds: [id] },
      user.sub,
    );
  }

  @Post(':id/exit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dar de baja al animal con motivo (venta, muerte, hurto, descarte)' })
  @ApiOkResponse({ type: AnimalResponseDto })
  exit(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: ExitAnimalDto,
  ) {
    return this.service.exit(id, user.organizationId, dto, user.sub);
  }

  @Get(':id/movements')
  @ApiOperation({ summary: 'Historial de traslados del animal' })
  @ApiOkResponse({ description: 'Traslados del más reciente al más antiguo' })
  movements(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.movements(id, user.organizationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de animal con historial de eventos' })
  @ApiOkResponse({ type: AnimalResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findOne(id, user.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar datos del animal' })
  @ApiOkResponse({ type: AnimalResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: Partial<CreateAnimalDto>,
  ) {
    return this.service.update(id, user.organizationId, dto);
  }

  /**
   * @deprecated Usar POST :id/exit. Este borrado no guarda POR QUÉ salió el
   * animal, y sin motivo el inventario de salidas no se puede reconstruir.
   * Se mantiene porque el frontend anterior al despliegue todavía lo llama.
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '[obsoleto] Dar de baja sin motivo — usar POST :id/exit' })
  @ApiNoContentResponse({ description: 'Animal dado de baja correctamente' })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.softDelete(id, user.organizationId);
  }
}
