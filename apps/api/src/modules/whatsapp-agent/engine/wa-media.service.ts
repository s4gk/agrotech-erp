import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { REDIS_CLIENT } from '../../../config/redis.module';

/** Vida de un enlace de descarga. Suficiente para que Twilio lo busque y reintente. */
const LINK_TTL_SEC = 30 * 60;
/** Cada cuánto se barren los archivos caducados del disco. */
const SWEEP_EVERY_MS = 15 * 60 * 1000;

export interface StoredMedia {
  filePath: string;
  fileName: string;
  mimetype: string;
}

/**
 * Canal de medios efímero para el agente.
 *
 * Twilio no acepta binarios: para mandar un PDF hay que darle una URL que él
 * pueda descargar SIN credenciales. Pero `/uploads` de este ERP está
 * autenticado a propósito (se cerró en la auditoría de junio), y volver a
 * abrirlo para que el bot pueda mandar un reporte sería deshacer esa decisión.
 *
 * En vez de eso: el archivo se guarda fuera del árbol público, y se expone bajo
 * un token aleatorio de 32 bytes con caducidad corta. No es adivinable, no
 * queda indexado y desaparece solo. Lo que se comparte es un enlace de un solo
 * uso práctico, no una carpeta abierta.
 */
@Injectable()
export class WaMediaService implements OnModuleInit {
  private readonly logger = new Logger(WaMediaService.name);
  private readonly dir: string;
  private readonly baseUrl: string;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    config: ConfigService,
  ) {
    const uploads = config.get<string>('UPLOADS_DIR') ?? path.resolve(process.cwd(), 'uploads');
    this.dir = path.resolve(uploads, 'wa-media');
    this.baseUrl = (config.get<string>('WHATSAPP_WEBHOOK_BASE_URL') ?? '').replace(/\/+$/, '');
  }

  async onModuleInit() {
    await fs.mkdir(this.dir, { recursive: true });
    // Barrido periódico: Redis caduca la clave, pero el archivo en disco no se
    // borra solo. Sin esto el directorio crece para siempre.
    const timer = setInterval(() => void this.sweep(), SWEEP_EVERY_MS);
    timer.unref();
    await this.sweep();
  }

  /** ¿Está configurada la URL pública que Twilio necesita para descargar? */
  get ready(): boolean {
    return this.baseUrl.startsWith('http');
  }

  /** Guarda el binario y devuelve la URL pública temporal. */
  async publish(buffer: Buffer, fileName: string, mimetype: string): Promise<string> {
    if (!this.ready) {
      throw new Error(
        'WHATSAPP_WEBHOOK_BASE_URL no está configurada: sin URL pública no se puede enviar el archivo.',
      );
    }
    const token = crypto.randomBytes(32).toString('hex');
    const safeName = path.basename(fileName).replace(/[^\w.\-]/g, '_').slice(0, 80);
    const filePath = path.join(this.dir, `${token}-${safeName}`);

    await fs.writeFile(filePath, buffer);
    await this.redis.set(
      this.key(token),
      JSON.stringify({ filePath, fileName: safeName, mimetype } satisfies StoredMedia),
      'EX',
      LINK_TTL_SEC,
    );

    return `${this.baseUrl}/api/v1/wa-media/${token}`;
  }

  /** Resuelve un token a su archivo, o null si caducó o nunca existió. */
  async resolve(token: string): Promise<StoredMedia | null> {
    // El token viene de una URL pública: se valida la FORMA antes de tocar Redis
    // o el disco, para que un `../` no llegue nunca a un path.
    if (!/^[a-f0-9]{64}$/.test(token)) return null;
    const raw = await this.redis.get(this.key(token));
    if (!raw) return null;
    try {
      const media = JSON.parse(raw) as StoredMedia;
      // Cinturón: el archivo tiene que estar dentro del directorio del canal.
      if (!path.resolve(media.filePath).startsWith(this.dir + path.sep)) return null;
      await fs.access(media.filePath);
      return media;
    } catch {
      return null;
    }
  }

  private key(token: string) { return `wa:v2:media:${token}`; }

  /** Borra del disco lo que ya caducó en Redis. */
  private async sweep(): Promise<void> {
    try {
      const entries = await fs.readdir(this.dir);
      const cutoff = Date.now() - LINK_TTL_SEC * 1000;
      for (const name of entries) {
        const full = path.join(this.dir, name);
        const stat = await fs.stat(full).catch(() => null);
        if (stat && stat.mtimeMs < cutoff) {
          await fs.unlink(full).catch(() => undefined);
        }
      }
    } catch (err) {
      this.logger.warn(`No se pudo barrer el canal de medios: ${(err as Error).message}`);
    }
  }
}
