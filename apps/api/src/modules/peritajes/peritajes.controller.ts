import {
  BadRequestException,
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
import { PeritajesService } from './peritajes.service';
import {
  CreatePeritajeSchemaDto,
  UpdatePeritajeSchemaDto,
  CreatePeritajeDto,
  UpdatePeritajeDto,
} from './dto/peritaje.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { FileAccessGuard } from '../../common/guards/file-access.guard';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import {
  PeritajeSchemaResponseDto,
  PaginatedPeritajeSchemaResponseDto,
} from './dto/responses/peritaje-schema.response';
import {
  PeritajeResponseDto,
  PeritajeListItemResponseDto,
  PeritajeNextNumberResponseDto,
  PaginatedPeritajeResponseDto,
} from './dto/responses/peritaje.response';

const FILE_KINDS = ['photos', 'signatures'] as const;
type FileKind = (typeof FILE_KINDS)[number];

@ApiTags('Peritajes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'peritajes', version: '1' })
export class PeritajesController {
  constructor(private readonly service: PeritajesService) {}

  // schemas
  @Get('schemas')
  @ApiOperation({ summary: 'Listar schemas de peritajes (globales + propios) — sobre { data, meta }' })
  @ApiOkResponse({ type: PaginatedPeritajeSchemaResponseDto })
  listSchemas(
    @CurrentUser() user: JwtPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listSchemas(user.organizationId, {
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Post('schemas')
  @ApiOperation({ summary: 'Crear schema propio de peritaje' })
  @ApiCreatedResponse({ type: PeritajeSchemaResponseDto })
  createSchema(@CurrentUser() user: JwtPayload, @Body() dto: CreatePeritajeSchemaDto) {
    return this.service.createSchema(user.organizationId, dto);
  }

  @Get('schemas/:id')
  @ApiOperation({ summary: 'Detalle del schema' })
  @ApiOkResponse({ type: PeritajeSchemaResponseDto })
  findSchema(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findSchema(id, user.organizationId);
  }

  @Patch('schemas/:id')
  @ApiOperation({ summary: 'Editar schema propio' })
  @ApiOkResponse({ type: PeritajeSchemaResponseDto })
  updateSchema(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdatePeritajeSchemaDto,
  ) {
    return this.service.updateSchema(id, user.organizationId, dto);
  }

  // peritajes
  @Get()
  @ApiOperation({ summary: 'Listar peritajes — sobre { data, meta }' })
  @ApiOkResponse({ type: PaginatedPeritajeResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query('farmId') farmId?: string,
    @Query('animalId') animalId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listPeritajes(user.organizationId, {
      farmId,
      animalId,
      page: page ? +page : undefined,
      limit: limit ? +limit : undefined,
    });
  }

  @Get('next-number')
  @ApiOperation({ summary: 'Sugerir número de peritaje del año' })
  @ApiOkResponse({ type: PeritajeNextNumberResponseDto })
  nextNumber(@CurrentUser() user: JwtPayload) {
    return this.service.nextPeritajeNumber(user.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Crear peritaje' })
  @ApiCreatedResponse({ type: PeritajeResponseDto })
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreatePeritajeDto) {
    return this.service.createPeritaje(user.organizationId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de peritaje (con schema hidratado)' })
  @ApiOkResponse({ type: PeritajeResponseDto })
  findOne(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.findPeritaje(id, user.organizationId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Actualizar peritaje (responses, photos, signature, status)' })
  @ApiOkResponse({ type: PeritajeResponseDto })
  update(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdatePeritajeDto,
  ) {
    return this.service.updatePeritaje(id, user.organizationId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Eliminar peritaje' })
  @ApiOkResponse({ type: PeritajeResponseDto })
  remove(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    return this.service.removePeritaje(id, user.organizationId);
  }

  /**
   * Sirve fotos/firmas de un peritaje con aislamiento por tenant. Reemplaza el
   * antiguo servido estático de /uploads (que sólo exigía un JWT válido, sin
   * comprobar pertenencia). Autentica por cookie `refresh_token` (FileAccessGuard)
   * para que las <img> del frontend sigan funcionando sin header Authorization;
   * @Public() omite el JwtAuthGuard de clase (que exige Bearer).
   */
  @Public()
  @UseGuards(FileAccessGuard)
  @Get(':id/files/:kind/:filename')
  @ApiOperation({ summary: 'Descargar foto/firma de un peritaje (aislado por organización)' })
  @ApiOkResponse({ description: 'Archivo binario (imagen). Content-Type determinado por Express según la extensión.' })
  async file(
    @Param('id') id: string,
    @Param('kind') kind: string,
    @Param('filename') filename: string,
    @CurrentUser() user: JwtPayload,
    @Res() res: Response,
  ) {
    if (!FILE_KINDS.includes(kind as FileKind)) {
      throw new BadRequestException('Tipo de archivo inválido');
    }
    const filePath = await this.service.resolveFile(
      id,
      user.organizationId,
      kind as FileKind,
      filename,
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.sendFile(filePath);
  }
}
