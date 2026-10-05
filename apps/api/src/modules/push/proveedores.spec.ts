// Canales FCM y APNs sin red: se inyecta el transporte y se verifican la
// firma de los JWT con llaves generadas aquí y la lectura de las respuestas.
import * as crypto from 'crypto';
import { ProveedorApns, ProveedorFcm, cargarApns, cargarFcm, firmarJwt } from './proveedores';

const decodificar = (jwt: string) => jwt.split('.').slice(0, 2).map((p) => JSON.parse(Buffer.from(p, 'base64url').toString()));

function verificar(jwt: string, publica: crypto.KeyObject, es256: boolean) {
  const [h, c, f] = jwt.split('.');
  return crypto.verify(
    'sha256',
    Buffer.from(`${h}.${c}`),
    es256 ? { key: publica, dsaEncoding: 'ieee-p1363' } : publica,
    Buffer.from(f!, 'base64url'),
  );
}

describe('firmarJwt', () => {
  it('RS256 (Google) y ES256 (Apple) verificables con la llave pública', () => {
    const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pem = (k: crypto.KeyObject) => k.export({ type: 'pkcs8', format: 'pem' }).toString();

    const g = firmarJwt({ alg: 'RS256', typ: 'JWT' }, { iss: 'x' }, pem(rsa.privateKey));
    const a = firmarJwt({ alg: 'ES256', kid: 'K' }, { iss: 'T' }, pem(ec.privateKey));

    expect(verificar(g, rsa.publicKey, false)).toBe(true);
    expect(verificar(a, ec.publicKey, true)).toBe(true);
    // ES256 en formato JOSE: 64 bytes exactos (no DER).
    expect(Buffer.from(a.split('.')[2]!, 'base64url')).toHaveLength(64);
  });
});

describe('ProveedorFcm', () => {
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const cuenta = {
    project_id: 'agrotech-test',
    client_email: 'push@agrotech-test.iam.gserviceaccount.com',
    private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
  const respuesta = (status: number, cuerpo: unknown) =>
    ({ ok: status < 300, status, json: async () => cuerpo, text: async () => JSON.stringify(cuerpo) }) as Response;

  it('pide token OAuth una vez, lo reusa y manda a la API v1', async () => {
    const http = jest
      .fn()
      .mockResolvedValueOnce(respuesta(200, { access_token: 'ya29', expires_in: 3600 }))
      .mockResolvedValue(respuesta(200, { name: 'ok' }));
    const fcm = new ProveedorFcm(cuenta, http as unknown as typeof fetch);

    await expect(fcm.enviar('tokA', { titulo: 'T', cuerpo: 'C', datos: { ruta: '/x' } })).resolves.toEqual({ ok: true });
    await fcm.enviar('tokB', { titulo: 'T', cuerpo: 'C' });

    expect(http).toHaveBeenCalledTimes(3);
    expect(http.mock.calls[1][0]).toBe('https://fcm.googleapis.com/v1/projects/agrotech-test/messages:send');
    expect(http.mock.calls[1][1].headers.Authorization).toBe('Bearer ya29');
    expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({
      message: { token: 'tokA', notification: { title: 'T', body: 'C' }, data: { ruta: '/x' } },
    });
  });

  it('404 UNREGISTERED marca el token como inválido; un 500 no', async () => {
    const http = jest
      .fn()
      .mockResolvedValueOnce(respuesta(200, { access_token: 'ya29', expires_in: 3600 }))
      .mockResolvedValueOnce(respuesta(404, { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }))
      .mockResolvedValueOnce(respuesta(500, {}));
    const fcm = new ProveedorFcm(cuenta, http as unknown as typeof fetch);

    await expect(fcm.enviar('t', { titulo: 'T', cuerpo: 'C' })).resolves.toMatchObject({ ok: false, tokenInvalido: true });
    await expect(fcm.enviar('t', { titulo: 'T', cuerpo: 'C' })).resolves.toMatchObject({ ok: false, tokenInvalido: false });
  });
});

describe('ProveedorApns', () => {
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const cred = {
    llaveP8: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    keyId: 'ABC123DEFG',
    teamId: 'TEAM123456',
    bundleId: 'co.agrotech.erp',
    produccion: true,
  };

  it('manda al APNs de producción con el JWT del equipo y el topic del bundle', async () => {
    const transporte = jest.fn().mockResolvedValue({ status: 200, cuerpo: '' });
    const apns = new ProveedorApns(cred, transporte);

    await expect(apns.enviar('a1b2', { titulo: 'T', cuerpo: 'C', datos: { ruta: '/x' } })).resolves.toEqual({ ok: true });

    const [origen, cab, cuerpo] = transporte.mock.calls[0];
    expect(origen).toBe('https://api.push.apple.com');
    expect(cab[':path']).toBe('/3/device/a1b2');
    expect(cab['apns-topic']).toBe('co.agrotech.erp');
    const [h, c] = decodificar(cab.authorization.replace('bearer ', ''));
    expect(h).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(c.iss).toBe('TEAM123456');
    expect(JSON.parse(cuerpo)).toEqual({ aps: { alert: { title: 'T', body: 'C' }, sound: 'default' }, ruta: '/x' });
  });

  it('410 y BadDeviceToken invalidan el token', async () => {
    const transporte = jest
      .fn()
      .mockResolvedValueOnce({ status: 410, cuerpo: '{"reason":"Unregistered"}' })
      .mockResolvedValueOnce({ status: 400, cuerpo: '{"reason":"BadDeviceToken"}' })
      .mockResolvedValueOnce({ status: 429, cuerpo: '{"reason":"TooManyRequests"}' });
    const apns = new ProveedorApns({ ...cred, produccion: false }, transporte);
    const m = { titulo: 'T', cuerpo: 'C' };

    await expect(apns.enviar('x', m)).resolves.toMatchObject({ tokenInvalido: true });
    await expect(apns.enviar('x', m)).resolves.toMatchObject({ tokenInvalido: true });
    await expect(apns.enviar('x', m)).resolves.toMatchObject({ tokenInvalido: false });
    expect(transporte.mock.calls[0][0]).toBe('https://api.sandbox.push.apple.com');
  });
});

describe('credenciales desde el entorno', () => {
  it('sin variables: null (modo solo log)', () => {
    expect(cargarFcm(() => undefined)).toBeNull();
    expect(cargarApns(() => undefined)).toBeNull();
  });

  it('APNs: bundle por defecto y producción salvo APNS_PRODUCTION=false', () => {
    const env: Record<string, string> = { APNS_KEY_FILE: '/k.p8', APNS_KEY_ID: 'K', APNS_TEAM_ID: 'T' };
    const c = cargarApns((k) => env[k], () => 'PEM');
    expect(c).toEqual({ llaveP8: 'PEM', keyId: 'K', teamId: 'T', bundleId: 'co.agrotech.erp', produccion: true });
    env.APNS_PRODUCTION = 'false';
    expect(cargarApns((k) => env[k], () => 'PEM')?.produccion).toBe(false);
  });

  it('FCM: un JSON incompleto se rechaza con un mensaje claro', () => {
    expect(() => cargarFcm(() => '/sa.json', () => '{"project_id":"p"}')).toThrow(/client_email/);
  });
});
