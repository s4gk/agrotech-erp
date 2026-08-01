import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { InvalidDataUrlError, isDataUrl, parseDataUrl } from './data-url.util';

/**
 * Almacenamiento de archivos en el filesystem local.
 *
 * Reemplaza el guardado de imágenes en base64 dentro de la base de datos:
 * decodifica el data URL, escribe el binario en disco y persiste solo una
 * URL pública relativa (servida vía `useStaticAssets` bajo {@link publicPrefix}).
 *
 * Nota: cuando haya MinIO/S3 disponible (ver roadmap de infra), esta es la
 * única pieza a sustituir — la firma `saveDataUrl` no cambia.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  /** Directorio raíz donde se escriben los archivos subidos. */
  readonly rootDir: string;

  /** Prefijo público bajo el que se sirven (debe coincidir con useStaticAssets). */
  readonly publicPrefix = '/uploads';

  constructor(config: ConfigService) {
    const configured = config.get<string>('UPLOADS_DIR');
    this.rootDir = configured ? path.resolve(configured) : path.resolve(process.cwd(), 'uploads');
    this.logger.log(`Uploads dir: ${this.rootDir} (servido en ${this.publicPrefix})`);
  }

  /**
   * Persiste un data URL base64 como archivo y devuelve su URL pública relativa.
   *
   * Idempotente: si `value` ya es una URL/ruta almacenada (no un data URL), se
   * devuelve tal cual — así un update que no re-sube la imagen no la duplica.
   *
   * @param value  data URL (`data:image/...;base64,...`) o URL ya almacenada
   * @param subdir subcarpeta lógica, p.ej. `peritajes/photos`
   */
  async saveDataUrl(value: string, subdir: string): Promise<string> {
    if (!isDataUrl(value)) return value; // ya almacenado o URL externa

    let parsed;
    try {
      parsed = parseDataUrl(value);
    } catch (err) {
      if (err instanceof InvalidDataUrlError) throw new BadRequestException(err.message);
      throw err;
    }

    const safeSubdir = subdir.replace(/[^a-z0-9/_-]/gi, '');
    const dir = path.join(this.rootDir, safeSubdir);
    await fs.mkdir(dir, { recursive: true });

    const name = `${crypto.randomUUID()}.${parsed.ext}`;
    await fs.writeFile(path.join(dir, name), parsed.buffer);

    return `${this.publicPrefix}/${safeSubdir}/${name}`;
  }

  /**
   * Resuelve un nombre de archivo (subdir + filename) a una ruta absoluta en disco,
   * blindando contra path traversal: el resultado SIEMPRE debe quedar dentro de
   * `rootDir`/`subdir`, si no lanza. No toca el filesystem (no verifica existencia).
   *
   * @param subdir   subcarpeta lógica, p.ej. `peritajes/photos`
   * @param filename nombre del archivo (sin separadores de ruta)
   */
  resolveFilePath(subdir: string, filename: string): string {
    if (filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
      throw new BadRequestException('Nombre de archivo inválido');
    }
    const safeSubdir = subdir.replace(/[^a-z0-9/_-]/gi, '');
    const baseDir = path.resolve(this.rootDir, safeSubdir);
    const full = path.resolve(baseDir, filename);
    // El resultado debe quedar contenido en baseDir (defensa en profundidad).
    if (full !== baseDir && !full.startsWith(baseDir + path.sep)) {
      throw new BadRequestException('Ruta de archivo fuera de límites');
    }
    return full;
  }
}
