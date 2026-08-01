import { Injectable, NotFoundException, OnModuleInit, Logger } from '@nestjs/common';
import * as path from 'path';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import {
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import {
  CreatePeritajeSchemaDto,
  UpdatePeritajeSchemaDto,
  CreatePeritajeDto,
  UpdatePeritajeDto,
} from './dto/peritaje.dto';

const SEED_SCHEMAS: CreatePeritajeSchemaDto[] = [
  {
    name: 'Valoración comercial de hato',
    peritajeType: 'cattle_valuation',
    description: 'Valoración técnica del hato para venta o garantía crediticia.',
    sections: [
      {
        title: 'Datos generales',
        fields: [
          { name: 'cliente', label: 'Cliente', type: 'text', required: true },
          { name: 'finca', label: 'Finca / predio', type: 'text', required: true },
          { name: 'fecha_visita', label: 'Fecha de visita', type: 'date', required: true },
          { name: 'motivo', label: 'Motivo del peritaje', type: 'select', required: true,
            options: ['Compra-venta', 'Garantía bancaria', 'Liquidación de sociedad', 'Sucesión', 'Otro'] },
        ],
      },
      {
        title: 'Composición del hato',
        fields: [
          { name: 'cantidad_vacas', label: 'Vacas adultas', type: 'number', required: true, helpText: 'Hembras >24 meses' },
          { name: 'cantidad_novillas', label: 'Novillas de vientre', type: 'number' },
          { name: 'cantidad_terneros', label: 'Terneros (<12 meses)', type: 'number' },
          { name: 'cantidad_toros', label: 'Toros reproductores', type: 'number' },
          { name: 'cantidad_mautes', label: 'Mautes / novillos de ceba', type: 'number' },
          { name: 'raza_predominante', label: 'Raza predominante', type: 'text' },
        ],
      },
      {
        title: 'Estado sanitario y productivo',
        fields: [
          { name: 'condicion_corporal', label: 'Condición corporal promedio (1-5)', type: 'number',
            helpText: '1 muy delgado, 5 muy gordo' },
          { name: 'estado_sanitario', label: 'Estado sanitario', type: 'select',
            options: ['Excelente', 'Bueno', 'Regular', 'Deficiente'] },
          { name: 'plan_vacunal', label: 'Cumplimiento del plan vacunal', type: 'select',
            options: ['Al día', 'Parcial', 'Atrasado', 'No registrado'] },
          { name: 'observaciones_sanitarias', label: 'Observaciones sanitarias', type: 'textarea' },
        ],
      },
      {
        title: 'Avalúo',
        fields: [
          { name: 'valor_total_estimado', label: 'Valor total estimado (COP)', type: 'number', required: true },
          { name: 'metodologia', label: 'Metodología de valuación', type: 'textarea', required: true,
            helpText: 'Comparable de mercado, peso x precio kg, dictamen experto, etc.' },
          { name: 'observaciones_finales', label: 'Observaciones finales', type: 'textarea' },
        ],
      },
    ],
  },
  {
    name: 'Peritaje sanitario por mortalidad',
    peritajeType: 'mortality_inspection',
    description: 'Dictamen técnico ante muerte animal — uso ante aseguradoras o ICA.',
    sections: [
      {
        title: 'Identificación del animal',
        fields: [
          { name: 'chapeta', label: 'Chapeta', type: 'text', required: true },
          { name: 'raza', label: 'Raza', type: 'text' },
          { name: 'sexo', label: 'Sexo', type: 'select', options: ['Macho', 'Hembra'] },
          { name: 'edad_meses', label: 'Edad aproximada (meses)', type: 'number' },
          { name: 'peso_estimado', label: 'Peso estimado al momento de muerte (kg)', type: 'number' },
        ],
      },
      {
        title: 'Circunstancias',
        fields: [
          { name: 'fecha_muerte', label: 'Fecha de muerte', type: 'date', required: true },
          { name: 'lugar', label: 'Lugar (potrero/corral)', type: 'text' },
          { name: 'hora_aprox', label: 'Hora aproximada', type: 'text' },
          { name: 'descubridor', label: 'Encontrado por', type: 'text' },
        ],
      },
      {
        title: 'Diagnóstico',
        fields: [
          { name: 'causa_probable', label: 'Causa probable', type: 'select', required: true,
            options: [
              'Enfermedad infecciosa',
              'Intoxicación',
              'Trauma / accidente',
              'Mordedura de serpiente',
              'Rayo',
              'Parto distócico',
              'Causa desconocida',
              'Otro',
            ] },
          { name: 'descripcion_lesiones', label: 'Descripción de lesiones encontradas', type: 'textarea' },
          { name: 'muestras_tomadas', label: 'Se tomaron muestras para laboratorio', type: 'boolean' },
          { name: 'recomendaciones', label: 'Recomendaciones al productor', type: 'textarea' },
        ],
      },
    ],
  },
  {
    name: 'Inventario base para garantía bancaria',
    peritajeType: 'bank_collateral',
    description: 'Inventario formal del hato como garantía prendaria ante entidad financiera.',
    sections: [
      {
        title: 'Entidad financiera',
        fields: [
          { name: 'banco', label: 'Banco / cooperativa', type: 'text', required: true },
          { name: 'numero_operacion', label: 'Número de operación / crédito', type: 'text' },
          { name: 'monto_credito', label: 'Monto del crédito (COP)', type: 'number' },
        ],
      },
      {
        title: 'Inventario en garantía',
        fields: [
          { name: 'total_cabezas', label: 'Total cabezas en garantía', type: 'number', required: true },
          { name: 'valor_unitario_promedio', label: 'Valor unitario promedio (COP)', type: 'number', required: true },
          { name: 'valor_total_garantia', label: 'Valor total de la garantía (COP)', type: 'number', required: true },
          { name: 'cobertura_porcentaje', label: 'Cobertura sobre el crédito (%)', type: 'number',
            helpText: 'Valor garantía / monto crédito × 100' },
        ],
      },
      {
        title: 'Condiciones',
        fields: [
          { name: 'plazo_meses', label: 'Plazo del crédito (meses)', type: 'number' },
          { name: 'frecuencia_revision', label: 'Frecuencia de revisión de inventario', type: 'select',
            options: ['Trimestral', 'Semestral', 'Anual'] },
          { name: 'observaciones', label: 'Observaciones', type: 'textarea' },
        ],
      },
    ],
  },
];

@Injectable()
export class PeritajesService implements OnModuleInit {
  private readonly logger = new Logger(PeritajesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Offload de imágenes en base64 a archivos en disco. Devuelve la firma y las
   * fotos con sus `dataUrl` reemplazados por URLs públicas (`/uploads/...`).
   * Idempotente: valores que ya son URL almacenada se dejan intactos.
   */
  private async persistMedia(media: {
    signature?: string;
    photos?: Array<{ dataUrl: string; caption?: string; addedAt?: string }>;
  }): Promise<{
    signature?: string;
    photos?: Array<{ dataUrl: string; caption?: string; addedAt?: string }>;
  }> {
    const signature = media.signature
      ? await this.storage.saveDataUrl(media.signature, 'peritajes/signatures')
      : media.signature;
    const photos = media.photos
      ? await Promise.all(
          media.photos.map(async (p) => ({
            ...p,
            dataUrl: await this.storage.saveDataUrl(p.dataUrl, 'peritajes/photos'),
          })),
        )
      : media.photos;
    return { signature, photos };
  }

  /**
   * Reescribe las URLs de media almacenadas (`/uploads/peritajes/<kind>/<file>`)
   * a la ruta del endpoint autenticado y aislado por tenant
   * (`/api/v1/peritajes/<id>/files/<kind>/<file>`). Así el frontend sigue
   * usando <img src> sin cambios, pero el acceso pasa por control de pertenencia.
   * Los datos en BD NO cambian (no requiere migración): la reescritura es sólo
   * en la respuesta. Idempotente y tolerante a valores ya reescritos/data URLs.
   */
  private mapMediaUrls<T extends { id: string; signature?: string | null; photos?: unknown }>(
    peritaje: T,
  ): T {
    const rewrite = (url: string | null | undefined): string | null | undefined => {
      if (!url || !url.startsWith(`${this.storage.publicPrefix}/peritajes/`)) return url;
      const rest = url.slice(`${this.storage.publicPrefix}/peritajes/`.length); // <kind>/<file>
      return `/api/v1/peritajes/${peritaje.id}/files/${rest}`;
    };
    const photos = Array.isArray(peritaje.photos)
      ? (peritaje.photos as Array<{ dataUrl?: string }>).map((p) => ({
          ...p,
          dataUrl: rewrite(p?.dataUrl) ?? p?.dataUrl,
        }))
      : peritaje.photos;
    return { ...peritaje, signature: rewrite(peritaje.signature), photos } as T;
  }

  async onModuleInit() {
    // Sembrar schemas globales si no existen
    for (const seed of SEED_SCHEMAS) {
      const existing = await this.prisma.peritajeSchema.findFirst({
        where: { organizationId: null, peritajeType: seed.peritajeType },
      });
      if (!existing) {
        await this.prisma.peritajeSchema.create({
          data: {
            organizationId: null,
            name: seed.name,
            peritajeType: seed.peritajeType,
            description: seed.description,
            sections: seed.sections as unknown as Prisma.InputJsonValue,
          },
        });
        this.logger.log(`Seed peritaje schema: ${seed.name}`);
      }
    }
  }

  // ─── schemas ───
  async listSchemas(
    organizationId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const where = {
      OR: [{ organizationId: null }, { organizationId }],
      isActive: true,
    };
    // Sin page/limit → devuelve todos (sin take), igual que antes. Con ellos → paginación real.
    const w = resolveListWindow(params, undefined);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.peritajeSchema.findMany({
        where,
        orderBy: [{ organizationId: 'asc' }, { name: 'asc' }],
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.peritajeSchema.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findSchema(id: string, organizationId: string) {
    const schema = await this.prisma.peritajeSchema.findFirst({
      where: { id, OR: [{ organizationId: null }, { organizationId }] },
    });
    if (!schema) throw new NotFoundException('Schema no encontrado');
    return schema;
  }

  async createSchema(organizationId: string, dto: CreatePeritajeSchemaDto) {
    return this.prisma.peritajeSchema.create({
      data: {
        organizationId,
        name: dto.name,
        peritajeType: dto.peritajeType,
        description: dto.description,
        version: dto.version ?? 1,
        sections: dto.sections as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async updateSchema(id: string, organizationId: string, dto: UpdatePeritajeSchemaDto) {
    const schema = await this.prisma.peritajeSchema.findFirst({
      where: { id, organizationId },
    });
    if (!schema) throw new NotFoundException('Schema editable no encontrado (los globales no se editan)');
    return this.prisma.peritajeSchema.update({
      where: { id },
      data: {
        name: dto.name ?? schema.name,
        description: dto.description ?? schema.description,
        isActive: dto.isActive ?? schema.isActive,
        sections: dto.sections
          ? (dto.sections as unknown as Prisma.InputJsonValue)
          : (schema.sections as unknown as Prisma.InputJsonValue),
        version: dto.sections ? schema.version + 1 : schema.version,
      },
    });
  }

  // ─── peritajes ───
  async listPeritajes(
    organizationId: string,
    params: { farmId?: string; animalId?: string; page?: number; limit?: number } = {},
  ) {
    const where = {
      organizationId,
      ...(params.farmId ? { farmId: params.farmId } : {}),
      ...(params.animalId ? { animalId: params.animalId } : {}),
    };
    // Sin page/limit → devuelve todos (sin take), igual que antes. Con ellos → paginación real.
    const w = resolveListWindow(params, undefined);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.peritaje.findMany({
        where,
        orderBy: { peritajeDate: 'desc' },
        include: {
          schema: { select: { id: true, name: true, peritajeType: true } },
        },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.peritaje.count({ where }),
    ]);
    return buildPageFromWindow(data.map((p) => this.mapMediaUrls(p)), total, w);
  }

  async findPeritaje(id: string, organizationId: string) {
    const peritaje = await this.prisma.peritaje.findFirst({
      where: { id, organizationId },
      include: { schema: true },
    });
    if (!peritaje) throw new NotFoundException('Peritaje no encontrado');
    return this.mapMediaUrls(peritaje);
  }

  async createPeritaje(organizationId: string, dto: CreatePeritajeDto) {
    await this.findSchema(dto.schemaId, organizationId);
    const media = await this.persistMedia({ signature: dto.signature, photos: dto.photos });
    const created = await this.prisma.peritaje.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        animalId: dto.animalId,
        schemaId: dto.schemaId,
        peritajeNumber: dto.peritajeNumber,
        peritoName: dto.peritoName,
        peritoTaxId: dto.peritoTaxId,
        peritajeDate: new Date(dto.peritajeDate),
        responses: dto.responses as unknown as Prisma.InputJsonValue,
        photos: (media.photos ?? []) as unknown as Prisma.InputJsonValue,
        signature: media.signature,
        status: dto.status ?? 'DRAFT',
        notes: dto.notes,
      },
      include: { schema: true },
    });
    return this.mapMediaUrls(created);
  }

  async updatePeritaje(id: string, organizationId: string, dto: UpdatePeritajeDto) {
    // Lectura cruda del existente (las URLs sin reescribir) para no re-persistir
    // rutas del endpoint en los campos de media al hacer merge.
    const existing = await this.prisma.peritaje.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundException('Peritaje no encontrado');
    const media = await this.persistMedia({ signature: dto.signature, photos: dto.photos });
    const updated = await this.prisma.peritaje.update({
      where: { id },
      data: {
        responses: dto.responses
          ? (dto.responses as unknown as Prisma.InputJsonValue)
          : (existing.responses as unknown as Prisma.InputJsonValue),
        photos: media.photos
          ? (media.photos as unknown as Prisma.InputJsonValue)
          : (existing.photos as unknown as Prisma.InputJsonValue),
        signature: media.signature ?? existing.signature,
        status: dto.status ?? existing.status,
        notes: dto.notes ?? existing.notes,
      },
      include: { schema: true },
    });
    return this.mapMediaUrls(updated);
  }

  async removePeritaje(id: string, organizationId: string) {
    await this.findPeritaje(id, organizationId);
    return this.prisma.peritaje.delete({ where: { id } });
  }

  /**
   * Resuelve, validando pertenencia por tenant, la ruta en disco de un archivo
   * (foto/firma) de un peritaje. Garantiza que:
   *   1. el peritaje exista y pertenezca a `organizationId` (cierra IDOR cross-tenant);
   *   2. el `filename` esté efectivamente referenciado por ese peritaje (no se
   *      puede pedir un archivo arbitrario aunque se sea dueño del peritaje);
   *   3. la ruta resultante quede dentro del directorio de uploads (anti traversal,
   *      vía StorageService.resolveFilePath).
   */
  async resolveFile(
    id: string,
    organizationId: string,
    kind: 'photos' | 'signatures',
    filename: string,
  ): Promise<string> {
    // Lectura cruda (sin reescritura de URLs) para comparar contra lo persistido.
    const peritaje = await this.prisma.peritaje.findFirst({
      where: { id, organizationId },
      select: { signature: true, photos: true },
    });
    if (!peritaje) throw new NotFoundException('Peritaje no encontrado');

    const subdir = `peritajes/${kind}`;
    const matchesFile = (url: unknown): boolean =>
      typeof url === 'string' && path.basename(url) === filename;

    let referenced = false;
    if (kind === 'signatures') {
      referenced = matchesFile(peritaje.signature);
    } else {
      const photos = (peritaje.photos ?? []) as Array<{ dataUrl?: string }>;
      referenced = photos.some((p) => matchesFile(p?.dataUrl));
    }
    if (!referenced) throw new NotFoundException('Archivo no encontrado');

    return this.storage.resolveFilePath(subdir, filename);
  }

  async nextPeritajeNumber(organizationId: string) {
    const year = new Date().getFullYear();
    const count = await this.prisma.peritaje.count({
      where: {
        organizationId,
        peritajeDate: {
          gte: new Date(year, 0, 1),
          lte: new Date(year, 11, 31, 23, 59, 59),
        },
      },
    });
    return { suggested: `PER-${year}-${String(count + 1).padStart(4, '0')}` };
  }
}
