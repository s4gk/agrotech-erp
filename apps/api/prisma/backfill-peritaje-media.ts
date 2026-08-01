/**
 * Backfill: migra firmas y fotos de peritajes guardadas como base64 (data URL)
 * en la base de datos a archivos en disco vía StorageService, dejando en la
 * columna solo la URL pública (`/uploads/...`).
 *
 * Idempotente: las filas que ya tienen URL se ignoran. Se puede correr varias veces.
 *
 *   cd apps/api && pnpm ts-node prisma/backfill-peritaje-media.ts
 */
import { PrismaClient } from '@prisma/client';
import { StorageService } from '../src/common/storage/storage.service';
import { isDataUrl } from '../src/common/storage/data-url.util';

// DATABASE_URL y UPLOADS_DIR se toman del entorno (cargar el .env de la raíz al invocar,
// p.ej.: `set -a; . ../../.env; set +a; pnpm ts-node prisma/backfill-peritaje-media.ts`).
const prisma = new PrismaClient();
const storage = new StorageService({
  get: () => process.env.UPLOADS_DIR,
} as unknown as ConstructorParameters<typeof StorageService>[0]);

type Photo = { dataUrl: string; caption?: string; addedAt?: string };

async function main() {
  const peritajes = await prisma.peritaje.findMany({
    select: { id: true, peritajeNumber: true, signature: true, photos: true },
  });

  let touched = 0;
  let files = 0;

  for (const p of peritajes) {
    let changed = false;

    let signature = p.signature;
    if (signature && isDataUrl(signature)) {
      signature = await storage.saveDataUrl(signature, 'peritajes/signatures');
      files++;
      changed = true;
    }

    const original = (Array.isArray(p.photos) ? p.photos : []) as unknown as Photo[];
    const photos: Photo[] = [];
    for (const ph of original) {
      if (ph && typeof ph.dataUrl === 'string' && isDataUrl(ph.dataUrl)) {
        photos.push({ ...ph, dataUrl: await storage.saveDataUrl(ph.dataUrl, 'peritajes/photos') });
        files++;
        changed = true;
      } else {
        photos.push(ph);
      }
    }

    if (changed) {
      await prisma.peritaje.update({
        where: { id: p.id },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: { signature, photos: photos as any },
      });
      touched++;
      console.log(`  ✓ ${p.peritajeNumber} (${p.id})`);
    }
  }

  console.log(
    `\nBackfill completo: ${touched}/${peritajes.length} peritajes actualizados, ${files} archivos escritos.`,
  );
}

main()
  .catch((err) => {
    console.error('Backfill falló:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
