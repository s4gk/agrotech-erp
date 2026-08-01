/**
 * Utilidades de paginación reutilizables.
 *
 * Convención del proyecto:
 *  - Los endpoints "nuevos" devuelven `{ data, meta }` (ver finance.service.ts como
 *    referencia canónica) y el front lee `r.data.data` (TransformInterceptor envuelve
 *    todo en `{ data: ... }`).
 *  - Los endpoints "viejos" devuelven un array plano. NO se les debe cambiar la forma de
 *    respuesta sin tocar el front (rompería `r.data.data`). Para esos casos usar
 *    `resolveTake()` y aplicar solo un `take` de seguridad.
 */

/** Límites por defecto y máximos para `take`. */
export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

/** Tope de seguridad para `findMany` sin paginación real (evita result sets ilimitados). */
export const SAFETY_TAKE = 200;

export interface PaginationParams {
  page?: number;
  limit?: number;
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

/**
 * Normaliza `{ page, limit }` y deriva `{ skip, take, page, limit }` para Prisma.
 * Aplica defaults y acota `limit` a `[1, MAX_LIMIT]`.
 */
export function resolvePagination(
  params: PaginationParams = {},
): { skip: number; take: number; page: number; limit: number } {
  const page = Math.max(1, Math.trunc(params.page ?? DEFAULT_PAGE) || DEFAULT_PAGE);
  const rawLimit = Math.trunc(params.limit ?? DEFAULT_LIMIT) || DEFAULT_LIMIT;
  const limit = Math.min(MAX_LIMIT, Math.max(1, rawLimit));
  return { skip: (page - 1) * limit, take: limit, page, limit };
}

/** Arma el sobre `{ data, meta }` con los totales. */
export function buildPage<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
): Paginated<T> {
  return {
    data,
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

/**
 * Devuelve un `take` de seguridad para listas que mantienen la forma de respuesta
 * de ARRAY plano (retrocompatibilidad con el front). Si el caller pasa un `limit`
 * válido lo respeta (acotado a MAX_LIMIT); si no, usa SAFETY_TAKE.
 */
export function resolveTake(limit?: number, fallback: number = SAFETY_TAKE): number {
  if (limit == null) return fallback;
  const n = Math.trunc(limit);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(MAX_LIMIT, n);
}

export interface ListWindow {
  skip: number;
  take: number | undefined;
  page: number;
  limit: number;
  paginated: boolean;
}

/**
 * Ventana de lista para el sobre uniforme `{ data, meta }`.
 *  - Si el cliente pasa `page` y/o `limit` → paginación REAL (skip/take acotados).
 *  - Si NO pasa nada → preserva el comportamiento previo del endpoint:
 *      · `fallbackTake` numérico → hasta ese tope en una sola página (= el `take` viejo).
 *      · `fallbackTake` undefined → devuelve TODO (sin `take`), una sola página.
 * Así migrar un endpoint a `{ data, meta }` no cambia los datos que ya devolvía.
 */
export function resolveListWindow(
  params: PaginationParams = {},
  fallbackTake?: number,
): ListWindow {
  const paginated = params.page != null || params.limit != null;
  if (paginated) {
    return { ...resolvePagination(params), paginated: true };
  }
  return { skip: 0, take: fallbackTake, page: 1, limit: fallbackTake ?? 0, paginated: false };
}

/** Arma `{ data, meta }` a partir de una `ListWindow` y el total real (count). */
export function buildPageFromWindow<T>(data: T[], total: number, w: ListWindow): Paginated<T> {
  const limit = w.limit && w.limit > 0 ? w.limit : total || 1;
  return {
    data,
    meta: { page: w.page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}
