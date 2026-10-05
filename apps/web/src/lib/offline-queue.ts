import { get, set } from 'idb-keyval';
import type { AxiosRequestConfig } from 'axios';
import { apiClient } from './api-client';
import { isOnline } from './connectivity';
import { useAuthStore } from '@/store/auth.store';

export const QUEUE_KEY = 'agrotech-sync-queue';
/**
 * Intentos con error transitorio (red caída a mitad, 5xx) antes de dejar la
 * entrada como "falló". NO se descarta: queda en Pendientes para reintentar.
 */
export const MAX_RETRIES = 10;

export type QueueMethod = 'POST' | 'PATCH';

/** Quién apuntó el dato. Solo se sube con esa misma cuenta. */
export interface QueueOwner {
  userId: string;
  organizationId: string;
}

export interface QueueError {
  /** Código HTTP, o null si ni siquiera hubo respuesta (sin red). */
  status: number | null;
  message: string;
  at: number;
}

export interface QueuedWrite {
  /**
   * Id de la entrada. Viaja al API como `clientRequestId`: si la señal se cae
   * justo después de que el servidor guardó, el reintento lleva el mismo id y
   * el API devuelve lo ya guardado en vez de duplicar (ver IdempotencyInterceptor).
   */
  id: string;
  /**
   * Ausente en las entradas encoladas por versiones anteriores, que solo sabían
   * hacer POST. Se lee siempre con `?? 'POST'`: un ganadero puede tener la cola
   * llena de pesajes de ayer cuando se despliegue esto, y esos tienen que salir.
   */
  method?: QueueMethod;
  endpoint: string; // p.ej. '/weights'
  payload: unknown;
  label: string; // descripción legible para el usuario
  invalidate: string[]; // raíces de queryKey a invalidar tras sync
  /**
   * Dos entradas con la misma clave son el mismo dato escrito dos veces: la
   * nueva reemplaza a la vieja en vez de acumularse. Es lo que evita que un
   * ordeño de 40 vacas corregidas a mano deje 300 peticiones en la cola.
   * Solo tiene sentido en escrituras idempotentes (PATCH).
   */
  coalesceKey?: string;
  createdAt: number;
  retries: number;
  /**
   * Cuenta que lo apuntó. Ausente en entradas viejas: las adopta la sesión
   * abierta (antes la cola se borraba al salir, así que solo pueden ser suyas).
   */
  owner?: QueueOwner;
  /**
   * Id del registro que esta entrada CREA, generado en el teléfono (animal
   * nuevo, turno de ordeño). Otras entradas lo usan antes de que exista en el
   * servidor: el pesaje del ternero recién apuntado, los litros del turno
   * abierto sin señal. Mientras esta entrada no suba, las que lo mencionan esperan.
   */
  provisionalId?: string;
  /** Último error transitorio, para explicarlo en Pendientes. */
  lastError?: QueueError;
  /**
   * El servidor lo rechazó (o se agotaron los intentos). Se conserva —con el
   * motivo— hasta que el usuario lo reintente o lo descarte a mano.
   */
  failed?: QueueError;
}

/**
 * UUID v4. `crypto.randomUUID` solo existe en contexto seguro (https/localhost)
 * y en producción todavía se sirve sobre http://<ip>; `getRandomValues` sí está
 * en cualquier contexto. El API valida estos ids con @IsUUID, así que el
 * formato tiene que ser un v4 de verdad, no un id cualquiera.
 */
export function nuevoId(): string {
  const c = globalThis.crypto;
  try {
    if (c?.randomUUID) return c.randomUUID();
  } catch {
    /* contexto inseguro: se sigue con getRandomValues */
  }
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ─── Estado observable ──────────────────────────────────────────────────────

export interface QueueState {
  /** Entradas de la cuenta actual que esperan subir. */
  pending: number;
  /** Entradas de la cuenta actual que el servidor rechazó. */
  failed: number;
  /** Entradas de OTRA cuenta en este teléfono (no se suben con esta sesión). */
  otherAccounts: number;
  /**
   * La sesión venció y el refresh no pudo renovarla. La cola queda en pausa
   * —sin perder nada— hasta que se entre de nuevo.
   */
  authRequired: boolean;
}

type Listener = (state: QueueState) => void;
const listeners = new Set<Listener>();
let authRequired = false;
let lastState: QueueState = { pending: 0, failed: 0, otherAccounts: 0, authRequired: false };

function currentOwner(): QueueOwner | null {
  const s = useAuthStore.getState();
  if (!s.user?.id || !s.currentOrganizationId) return null;
  return { userId: s.user.id, organizationId: s.currentOrganizationId };
}

function sameOwner(a: QueueOwner | undefined, b: QueueOwner | null): boolean {
  if (!a) return true; // entrada vieja: la adopta la sesión abierta
  return !!b && a.userId === b.userId && a.organizationId === b.organizationId;
}

function computeState(q: QueuedWrite[]): QueueState {
  const me = currentOwner();
  let pending = 0;
  let failed = 0;
  let otherAccounts = 0;
  for (const w of q) {
    // Sin sesión (pantalla de entrar) todo cuenta como pendiente: es lo que
    // hay que avisar antes de que entre alguien.
    if (me && !sameOwner(w.owner, me)) otherAccounts++;
    else if (w.failed) failed++;
    else pending++;
  }
  return { pending, failed, otherAccounts, authRequired };
}

function emit(q: QueuedWrite[]) {
  lastState = computeState(q);
  listeners.forEach((l) => l(lastState));
}

export async function readQueue(): Promise<QueuedWrite[]> {
  return (await get<QueuedWrite[]>(QUEUE_KEY)) ?? [];
}

async function writeQueue(q: QueuedWrite[]): Promise<void> {
  await set(QUEUE_KEY, q);
  emit(q);
}

/**
 * Las escrituras a la cola se encadenan: `enqueueWrite` lee, modifica y
 * guarda, y dos llamadas solapadas (dos vacas apuntadas en el mismo segundo)
 * se pisaban y una se perdía.
 */
let cadena: Promise<unknown> = Promise.resolve();
function enSerie<T>(fn: () => Promise<T>): Promise<T> {
  const r = cadena.then(fn, fn);
  cadena = r.catch(() => undefined);
  return r;
}

export interface EnqueueInput {
  method?: QueueMethod;
  endpoint: string;
  payload: unknown;
  label: string;
  invalidate: string[];
  coalesceKey?: string;
  provisionalId?: string;
  /** Reusar un id ya enviado (la petición en línea se cayó a mitad). */
  id?: string;
}

export function enqueueWrite(item: EnqueueInput): Promise<QueuedWrite> {
  return enSerie(async () => {
    const previa = await readQueue();
    const nueva: QueuedWrite = {
      ...item,
      id: item.id ?? nuevoId(),
      createdAt: Date.now(),
      retries: 0,
      owner: currentOwner() ?? undefined,
    };
    let q = previa;
    if (item.coalesceKey) {
      const vieja = previa.find((w) => w.coalesceKey === item.coalesceKey && !w.failed);
      q = previa.filter((w) => w !== vieja);
      // Dos PATCH al mismo registro se FUSIONAN: si primero se cambió el estado
      // y luego el potrero, reemplazar a secas perdería el estado.
      if (vieja && (vieja.method ?? 'POST') === 'PATCH' && esObjeto(vieja.payload) && esObjeto(nueva.payload)) {
        nueva.payload = { ...vieja.payload, ...nueva.payload };
      }
    }
    // La entrada nueva va al final aunque sustituya a una anterior: al recuperar
    // señal se manda el último valor escrito, que es el que el ganadero ve en
    // pantalla.
    q.push(nueva);
    await writeQueue(q);
    return nueva;
  });
}

/** Total de entradas que esperan subir (cuenta actual, sin las fallidas). */
export async function getQueueSize(): Promise<number> {
  return computeState(await readQueue()).pending;
}

export async function getQueueState(): Promise<QueueState> {
  const s = computeState(await readQueue());
  lastState = s;
  return s;
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Entradas de la cuenta actual, en orden, para la pantalla de Pendientes. */
export async function listMyQueue(): Promise<QueuedWrite[]> {
  const me = currentOwner();
  return (await readQueue()).filter((w) => sameOwner(w.owner, me));
}

/** Vuelve a poner en la fila una entrada fallida (el usuario tocó "Reintentar"). */
export function retryEntry(id: string): Promise<void> {
  return enSerie(async () => {
    const q = await readQueue();
    await writeQueue(
      q.map((w) => (w.id === id ? { ...w, failed: undefined, lastError: undefined, retries: 0 } : w)),
    );
  });
}

/**
 * Descarta a mano. Es la ÚNICA forma de que algo salga de la cola sin subir:
 * lo decide una persona viendo qué es y por qué falló, nunca el código.
 */
export function discardEntry(id: string): Promise<void> {
  return enSerie(async () => {
    const q = await readQueue();
    await writeQueue(q.filter((w) => w.id !== id));
  });
}

/** Borra todo lo de la cuenta actual (cerrar sesión eligiendo "borrar"). */
export function discardMine(): Promise<void> {
  return enSerie(async () => {
    const me = currentOwner();
    const q = await readQueue();
    await writeQueue(q.filter((w) => !sameOwner(w.owner, me)));
  });
}

/** La sesión volvió (login nuevo o refresh correcto): se quita la pausa. */
export function clearAuthRequired(): void {
  if (!authRequired) return;
  authRequired = false;
  lastState = { ...lastState, authRequired: false };
  listeners.forEach((l) => l(lastState));
}

// ─── Envío ──────────────────────────────────────────────────────────────────

export interface FlushResult {
  synced: number;
  /** Lo que el servidor rechazó en ESTA pasada, en palabras. */
  failedLabels: string[];
  invalidate: string[];
  /** Se cortó porque hay que volver a entrar. */
  authRequired: boolean;
  /** id provisional → id real, cuando el servidor devolvió otro. */
  remapped: Record<string, string>;
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

type ErrorInfo = { status: number | null; message: string; retryAfter: boolean };

function leerError(err: unknown): ErrorInfo {
  const e = err as {
    response?: { status?: number; data?: { message?: unknown }; headers?: Record<string, unknown> };
    message?: string;
  };
  const status = e?.response?.status ?? null;
  const raw = e?.response?.data?.message;
  const message = Array.isArray(raw)
    ? raw.filter((x) => typeof x === 'string').join('. ')
    : typeof raw === 'string'
      ? raw
      : status === null
        ? 'Sin conexión con el servidor'
        : `Error ${status}`;
  const headers = e?.response?.headers ?? {};
  const retryAfter = 'retry-after' in headers || 'Retry-After' in headers;
  return { status, message: message || `Error ${status}`, retryAfter };
}

/**
 * ¿El error es de SESIÓN y no del dato? Un 401 que el refresh no pudo salvar
 * (días sin señal y el refresh token venció) no dice nada malo del pesaje:
 * descartarlo —lo que pasaba antes— perdía el dato del campo. Un 403 cuenta
 * solo si el servidor dice que es por la sesión; un 403 de permisos es del
 * dato (ese usuario no puede hacer eso) y va a "falló".
 */
export function esErrorDeSesion(info: Pick<ErrorInfo, 'status' | 'message'>): boolean {
  if (info.status === 401) return true;
  return info.status === 403 && /sesi[oó]n|token|expir|autentic/i.test(info.message);
}

/** Red caída, servidor caído o "ahora no": se reintenta más tarde. */
export function esTransitorio(info: ErrorInfo): boolean {
  const s = info.status;
  return s === null || s >= 500 || s === 408 || s === 429 || (s === 409 && info.retryAfter);
}

function mencionaAlguno(item: QueuedWrite, ids: Set<string>): boolean {
  if (ids.size === 0) return false;
  const texto = item.endpoint + JSON.stringify(item.payload ?? null);
  for (const id of ids) if (texto.includes(id)) return true;
  return false;
}

function reemplazarId(item: QueuedWrite, de: string, a: string): QueuedWrite {
  if (!mencionaAlguno(item, new Set([de]))) return item;
  return {
    ...item,
    endpoint: item.endpoint.split(de).join(a),
    payload: item.payload === undefined ? undefined : JSON.parse(JSON.stringify(item.payload).split(de).join(a)),
  };
}

function idDeRespuesta(data: unknown): string | null {
  // El API envuelve todo en { data }. Hay respuestas que no traen id (traslados).
  const d = esObjeto(data) && 'data' in data ? (data as { data: unknown }).data : data;
  return esObjeto(d) && typeof d.id === 'string' ? d.id : null;
}

/** Marca de las peticiones que salen de la cola (ver api-client). */
export const DESDE_COLA = { _desdeCola: true } as const;

/**
 * Manda una escritura con su clientRequestId. El id viaja en el cuerpo (el API
 * lo quita antes de validar); si el cuerpo no es un objeto, va por cabecera.
 *
 * Red de seguridad para despliegues desfasados: un API anterior a la
 * idempotencia rechaza el campo con 400 «property clientRequestId should not
 * exist». En ese caso se reintenta UNA vez sin él (como funcionaba antes), en
 * vez de dejar toda la app sin poder guardar hasta que llegue el API nuevo.
 */
async function mandarConId<T>(
  method: QueueMethod,
  endpoint: string,
  payload: unknown,
  id: string,
  extra: AxiosRequestConfig = {},
): Promise<{ data: T }> {
  const enCuerpo = esObjeto(payload);
  const body = enCuerpo ? { ...payload, clientRequestId: id } : payload;
  const config: AxiosRequestConfig = enCuerpo ? { ...extra } : { ...extra, headers: { 'X-Client-Request-Id': id } };
  const send = (b: unknown, c: AxiosRequestConfig) =>
    method === 'PATCH' ? apiClient.patch<T>(endpoint, b, c) : apiClient.post<T>(endpoint, b, c);
  try {
    return await send(body, config);
  } catch (err) {
    if (enCuerpo && apiSinIdempotencia(err)) return send(payload, { ...extra });
    throw err;
  }
}

function apiSinIdempotencia(err: unknown): boolean {
  const e = err as { response?: { status?: number; data?: { message?: unknown } } };
  if (e?.response?.status !== 400) return false;
  const m = e.response.data?.message;
  const texto = Array.isArray(m) ? m.join(' ') : String(m ?? '');
  return /clientRequestId should not exist/.test(texto);
}

async function enviar(item: QueuedWrite): Promise<unknown> {
  const res = await mandarConId(item.method ?? 'POST', item.endpoint, item.payload, item.id, {
    ...DESDE_COLA,
  } as AxiosRequestConfig);
  return res.data;
}

let flushing = false;

/**
 * Evento de ventana con { idProvisional: idReal } cuando, al subir, el
 * servidor devolvió otro id. Las pantallas que guardan un id provisional (el
 * turno de ordeño abierto) lo escuchan para seguir apuntando al registro real.
 */
export const IDS_REMAPEADOS = 'agrotech:ids-remapeados';

const VACIO = (): FlushResult => ({
  synced: 0,
  failedLabels: [],
  invalidate: [],
  authRequired,
  remapped: {},
});

/**
 * Envía la cola en orden FIFO. Reglas:
 * - éxito: sale de la cola y se acumulan sus queryKeys a invalidar. Si creaba
 *   un registro con id provisional y el servidor devolvió OTRO (el turno ya lo
 *   había abierto otro ordeñador), las entradas siguientes se reescriben.
 * - sesión vencida (401): se para TODO, sin tocar nada, hasta volver a entrar.
 * - red/5xx/408/429/409-en-curso: se conserva (reintentos++; al tope, "falló").
 * - resto de 4xx: "falló" con el motivo, visible en Pendientes. Nunca se borra solo.
 * - una entrada que menciona el id provisional de otra que no ha subido espera
 *   su turno: el pesaje de un animal nuevo no sale antes que el alta.
 * - las entradas de otra cuenta no se tocan.
 */
export async function flushQueue(): Promise<FlushResult> {
  if (flushing || !isOnline()) return VACIO();
  const me = currentOwner();
  if (!me) return VACIO();
  flushing = true;

  const invalidate = new Set<string>();
  const failedLabels: string[] = [];
  const remapped: Record<string, string> = {};
  let synced = 0;
  let sesionCaida = false;

  try {
    const snapshot = await readQueue();
    // Estado de cada entrada del snapshot tras esta pasada (null = subió).
    const resultado = new Map<string, QueuedWrite | null>();
    // Ids provisionales de entradas que NO subieron: lo que los mencione espera.
    const bloqueados = new Set<string>();
    let trabajo = snapshot.slice();

    for (let i = 0; i < trabajo.length; i++) {
      const enFila = trabajo[i];
      if (!enFila) continue;
      let item: QueuedWrite = enFila;
      if (!sameOwner(item.owner, me)) {
        resultado.set(item.id, item);
        continue;
      }
      if (!item.owner) item = { ...item, owner: me };

      const espera = sesionCaida || !!item.failed || mencionaAlguno(item, bloqueados);
      if (espera) {
        resultado.set(item.id, item);
        if (item.provisionalId) bloqueados.add(item.provisionalId);
        continue;
      }

      try {
        const data = await enviar(item);
        synced++;
        item.invalidate.forEach((k) => invalidate.add(k));
        resultado.set(item.id, null);
        const real = item.provisionalId ? idDeRespuesta(data) : null;
        if (item.provisionalId && real && real !== item.provisionalId) {
          remapped[item.provisionalId] = real;
          const de = item.provisionalId;
          trabajo = trabajo.map((w, j) => (j > i ? reemplazarId(w, de, real) : w));
        }
      } catch (err) {
        const info = leerError(err);
        const at = Date.now();
        if (esErrorDeSesion(info)) {
          sesionCaida = true;
          resultado.set(item.id, item);
        } else if (esTransitorio(info)) {
          const retries = item.retries + 1;
          const lastError = { status: info.status, message: info.message, at };
          const agotado = retries >= MAX_RETRIES;
          resultado.set(item.id, {
            ...item,
            retries,
            lastError,
            failed: agotado
              ? { status: info.status, message: `No subió tras ${retries} intentos: ${info.message}`, at }
              : undefined,
          });
          if (agotado) failedLabels.push(item.label);
        } else {
          resultado.set(item.id, { ...item, failed: { status: info.status, message: info.message, at } });
          failedLabels.push(item.label);
        }
        if (item.provisionalId) bloqueados.add(item.provisionalId);
      }
    }

    // Se fusiona con la cola ACTUAL, no con el snapshot: mientras se subía, el
    // ganadero pudo apuntar otra vaca (va al final, intacta) o corregir una
    // (el coalesce quitó la vieja: no se resucita).
    await enSerie(async () => {
      const actual = await readQueue();
      const final: QueuedWrite[] = [];
      for (const w of actual) {
        if (resultado.has(w.id)) {
          const r = resultado.get(w.id);
          if (r) final.push(r);
        } else {
          let nueva = w;
          for (const [de, a] of Object.entries(remapped)) nueva = reemplazarId(nueva, de, a);
          final.push(nueva);
        }
      }
      await writeQueue(final);
    });
  } finally {
    flushing = false;
  }

  if (Object.keys(remapped).length > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(IDS_REMAPEADOS, { detail: remapped }));
  }
  if (sesionCaida !== authRequired) {
    authRequired = sesionCaida;
    emit(await readQueue());
  }
  return { synced, failedLabels, invalidate: [...invalidate], authRequired: sesionCaida, remapped };
}

// ─── Escritura con conciencia de conexión ───────────────────────────────────

export interface WriteMeta {
  label: string;
  invalidate: string[];
  coalesceKey?: string;
  /** Id del registro que se crea, si lo generó el teléfono (ver QueuedWrite). */
  provisionalId?: string;
}

/**
 * ¿Falló la petición en línea sin saber si llegó? Sin respuesta, o un
 * 502/503/504 del proxy. Ahí se encola con el MISMO id: si sí llegó, el API
 * lo reconoce y no duplica; si no, sale cuando vuelva la señal.
 */
function seCayoEnElCamino(err: unknown): boolean {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return status === undefined || status === 502 || status === 503 || status === 504;
}

/**
 * Escritura con conciencia de conexión: si hay red envía al instante; si no,
 * encola. Devuelve { queued: true } cuando se encoló para que la UI avise.
 */
export async function offlineCapableWrite<T>(
  method: QueueMethod,
  endpoint: string,
  payload: unknown,
  meta: WriteMeta,
): Promise<T | { queued: true }> {
  const id = nuevoId();
  const entrada: EnqueueInput = {
    id,
    method,
    endpoint,
    payload,
    label: meta.label,
    invalidate: meta.invalidate,
    coalesceKey: meta.coalesceKey,
    provisionalId: meta.provisionalId,
  };
  // Si ya hay cosas esperando de las que este dato depende (el pesaje del
  // animal dado de alta sin señal, o una corrección anterior del mismo
  // renglón), mandarlo ahora se adelantaría a ellas: va a la cola detrás,
  // aunque haya señal.
  const debeEsperar = isOnline() && (await debeIrALaCola(endpoint, payload, meta.coalesceKey));
  if (isOnline() && !debeEsperar) {
    try {
      const res = await mandarConId<T>(method, endpoint, payload, id);
      return res.data;
    } catch (err) {
      if (!seCayoEnElCamino(err)) throw err;
    }
  }
  await enqueueWrite(entrada);
  return { queued: true };
}

async function debeIrALaCola(endpoint: string, payload: unknown, coalesceKey?: string): Promise<boolean> {
  const me = currentOwner();
  const mias = (await readQueue()).filter((w) => sameOwner(w.owner, me) && !w.failed);
  if (coalesceKey && mias.some((w) => w.coalesceKey === coalesceKey)) return true;
  const ids = new Set(mias.filter((w) => w.provisionalId).map((w) => w.provisionalId as string));
  return mencionaAlguno({ endpoint, payload } as QueuedWrite, ids);
}

export function offlineCapablePost<T>(
  endpoint: string,
  payload: unknown,
  meta: WriteMeta,
): Promise<T | { queued: true }> {
  return offlineCapableWrite<T>('POST', endpoint, payload, meta);
}

/**
 * PATCH encolable. Pensado para el guardado incremental: el mismo renglón se
 * reescribe muchas veces mientras se ordeña, y solo debe viajar el último valor.
 */
export function offlineCapablePatch<T>(
  endpoint: string,
  payload: unknown,
  meta: WriteMeta,
): Promise<T | { queued: true }> {
  return offlineCapableWrite<T>('PATCH', endpoint, payload, meta);
}

export function isQueued(result: unknown): result is { queued: true } {
  return typeof result === 'object' && result !== null && (result as { queued?: boolean }).queued === true;
}

/** Estado más reciente sin ir a IndexedDB (para pintar al instante). */
export function peekQueueState(): QueueState {
  return lastState;
}

// ─── Para la pantalla de Pendientes ─────────────────────────────────────────

export type EstadoEntrada =
  | { tipo: 'esperando'; reintentos: number; ultimoError?: QueueError }
  | { tipo: 'fallo'; error: QueueError }
  | { tipo: 'bloqueado'; esperaA: string };

/**
 * Qué le pasa a cada entrada, en el orden de la cola. «Bloqueado» es lo que
 * no puede subir hasta que suba otra (el pesaje del animal cuya alta falló):
 * decirlo evita que el ganadero lo descarte creyendo que está roto.
 */
export function describirCola(q: QueuedWrite[]): Map<string, EstadoEntrada> {
  const out = new Map<string, EstadoEntrada>();
  const pendientes = new Map<string, string>(); // provisionalId → label
  for (const w of q) {
    let espera: string | null = null;
    for (const [id, label] of pendientes) {
      if (mencionaAlguno(w, new Set([id]))) {
        espera = label;
        break;
      }
    }
    if (w.failed) out.set(w.id, { tipo: 'fallo', error: w.failed });
    else if (espera) out.set(w.id, { tipo: 'bloqueado', esperaA: espera });
    else out.set(w.id, { tipo: 'esperando', reintentos: w.retries, ultimoError: w.lastError });
    if (w.provisionalId) pendientes.set(w.provisionalId, w.label);
  }
  return out;
}
