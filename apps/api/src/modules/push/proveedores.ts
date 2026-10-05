/**
 * Canales de envío push: FCM (Android) y APNs (iOS).
 *
 * iOS va DIRECTO a APNs y no por FCM: @capacitor/push-notifications entrega en
 * iPhone el token de APNs, no uno de FCM (eso exigiría meter el SDK de Firebase
 * en la app). Así la app no carga Firebase y basta la clave .p8 de Apple.
 *
 * Sin dependencias nuevas: los JWT se firman con `crypto` y se habla HTTP con
 * `fetch` (FCM) y `http2` (APNs exige HTTP/2).
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as http2 from 'http2';

export interface MensajePush {
  titulo: string;
  cuerpo: string;
  /** Pares clave/valor para la app (p. ej. a qué pantalla ir al tocar). */
  datos?: Record<string, string>;
}

export interface ResultadoEnvio {
  ok: boolean;
  /** El servicio dijo que el token ya no existe: hay que borrarlo. */
  tokenInvalido?: boolean;
  error?: string;
}

export interface ProveedorPush {
  enviar(token: string, msg: MensajePush): Promise<ResultadoEnvio>;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** JWT firmado. RS256 para Google, ES256 para Apple (firma en formato JOSE). */
export function firmarJwt(
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
  llavePem: string,
): string {
  const entrada = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const firma =
    header.alg === 'ES256'
      ? crypto.sign('sha256', Buffer.from(entrada), { key: llavePem, dsaEncoding: 'ieee-p1363' })
      : crypto.sign('sha256', Buffer.from(entrada), llavePem);
  return `${entrada}.${b64url(firma)}`;
}

// ─── FCM (Android) ──────────────────────────────────────────────────────────

export interface CuentaServicioFcm {
  project_id: string;
  client_email: string;
  private_key: string;
}

export class ProveedorFcm implements ProveedorPush {
  private acceso: { token: string; vence: number } | null = null;

  constructor(
    private readonly cuenta: CuentaServicioFcm,
    private readonly http: typeof fetch = fetch,
  ) {}

  private async tokenDeAcceso(): Promise<string> {
    const ahora = Math.floor(Date.now() / 1000);
    if (this.acceso && this.acceso.vence - 60 > ahora) return this.acceso.token;
    const assertion = firmarJwt(
      { alg: 'RS256', typ: 'JWT' },
      {
        iss: this.cuenta.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: ahora,
        exp: ahora + 3600,
      },
      this.cuenta.private_key,
    );
    const r = await this.http('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
    });
    if (!r.ok) throw new Error(`OAuth de Google respondió ${r.status}`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.acceso = { token: j.access_token, vence: ahora + (j.expires_in ?? 3600) };
    return j.access_token;
  }

  async enviar(token: string, msg: MensajePush): Promise<ResultadoEnvio> {
    try {
      const acceso = await this.tokenDeAcceso();
      const r = await this.http(
        `https://fcm.googleapis.com/v1/projects/${this.cuenta.project_id}/messages:send`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${acceso}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: { token, notification: { title: msg.titulo, body: msg.cuerpo }, data: msg.datos ?? {} },
          }),
        },
      );
      if (r.ok) return { ok: true };
      const texto = await r.text();
      // 404 UNREGISTERED: la app se desinstaló o el token rotó.
      const invalido = r.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(texto);
      return { ok: false, tokenInvalido: invalido, error: `FCM ${r.status}` };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}

// ─── APNs (iOS) ─────────────────────────────────────────────────────────────

export interface CredencialesApns {
  llaveP8: string;
  keyId: string;
  teamId: string;
  bundleId: string;
  produccion: boolean;
}

/** Hace la petición HTTP/2. Aparte para poder probar sin hablar con Apple. */
export type TransporteApns = (
  origen: string,
  cabeceras: Record<string, string>,
  cuerpo: string,
) => Promise<{ status: number; cuerpo: string }>;

const transporteHttp2: TransporteApns = (origen, cabeceras, cuerpo) =>
  new Promise((resolve, reject) => {
    const cliente = http2.connect(origen);
    cliente.on('error', reject);
    const req = cliente.request({ ':method': 'POST', ...cabeceras });
    let status = 0;
    let datos = '';
    req.on('response', (h) => (status = Number(h[':status'])));
    req.setEncoding('utf8');
    req.on('data', (c: string) => (datos += c));
    req.on('end', () => {
      cliente.close();
      resolve({ status, cuerpo: datos });
    });
    req.on('error', (e) => {
      cliente.close();
      reject(e);
    });
    req.end(cuerpo);
  });

export class ProveedorApns implements ProveedorPush {
  private jwt: { token: string; emitido: number } | null = null;

  constructor(
    private readonly cred: CredencialesApns,
    private readonly transporte: TransporteApns = transporteHttp2,
  ) {}

  private tokenProveedor(): string {
    const ahora = Math.floor(Date.now() / 1000);
    // Apple rechaza tokens de más de 1 h y también renovarlos a cada rato:
    // se reusa ~50 min.
    if (this.jwt && ahora - this.jwt.emitido < 50 * 60) return this.jwt.token;
    const token = firmarJwt({ alg: 'ES256', kid: this.cred.keyId }, { iss: this.cred.teamId, iat: ahora }, this.cred.llaveP8);
    this.jwt = { token, emitido: ahora };
    return token;
  }

  async enviar(token: string, msg: MensajePush): Promise<ResultadoEnvio> {
    const origen = this.cred.produccion ? 'https://api.push.apple.com' : 'https://api.sandbox.push.apple.com';
    try {
      const r = await this.transporte(
        origen,
        {
          ':path': `/3/device/${token}`,
          authorization: `bearer ${this.tokenProveedor()}`,
          'apns-topic': this.cred.bundleId,
          'apns-push-type': 'alert',
          'content-type': 'application/json',
        },
        JSON.stringify({ aps: { alert: { title: msg.titulo, body: msg.cuerpo }, sound: 'default' }, ...(msg.datos ?? {}) }),
      );
      if (r.status === 200) return { ok: true };
      // 410 Unregistered; 400 BadDeviceToken (p. ej. token de sandbox en producción).
      const invalido = r.status === 410 || /BadDeviceToken|Unregistered/.test(r.cuerpo);
      return { ok: false, tokenInvalido: invalido, error: `APNs ${r.status} ${r.cuerpo}`.trim() };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}

// ─── Credenciales desde el entorno ──────────────────────────────────────────

type LeerConfig = (clave: string) => string | undefined;

/** FCM_SERVICE_ACCOUNT_FILE → JSON de cuenta de servicio de Firebase. */
export function cargarFcm(leer: LeerConfig, leerArchivo = (p: string) => fs.readFileSync(p, 'utf8')): CuentaServicioFcm | null {
  const ruta = leer('FCM_SERVICE_ACCOUNT_FILE');
  if (!ruta) return null;
  const j = JSON.parse(leerArchivo(ruta)) as Partial<CuentaServicioFcm>;
  if (!j.project_id || !j.client_email || !j.private_key) {
    throw new Error('FCM_SERVICE_ACCOUNT_FILE no tiene project_id, client_email y private_key');
  }
  return { project_id: j.project_id, client_email: j.client_email, private_key: j.private_key };
}

/** APNS_KEY_FILE (.p8) + APNS_KEY_ID + APNS_TEAM_ID [+ APNS_BUNDLE_ID, APNS_PRODUCTION]. */
export function cargarApns(leer: LeerConfig, leerArchivo = (p: string) => fs.readFileSync(p, 'utf8')): CredencialesApns | null {
  const ruta = leer('APNS_KEY_FILE');
  const keyId = leer('APNS_KEY_ID');
  const teamId = leer('APNS_TEAM_ID');
  if (!ruta || !keyId || !teamId) return null;
  return {
    llaveP8: leerArchivo(ruta),
    keyId,
    teamId,
    bundleId: leer('APNS_BUNDLE_ID') || 'co.agrotech.erp',
    // Por defecto producción (TestFlight y App Store usan el APNs de producción;
    // solo una compilación de Xcode en modo depuración usa el sandbox).
    produccion: leer('APNS_PRODUCTION') !== 'false',
  };
}
