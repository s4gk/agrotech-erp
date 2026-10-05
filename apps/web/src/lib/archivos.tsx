import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { apiClient, servidorPersonalizado } from './api-client';

/**
 * Fotos y firmas protegidas (animales, peritajes) dentro de la app nativa.
 *
 * En la web las sirve el mismo servidor y un <img src="/api/v1/…"> basta: el
 * navegador manda la cookie de refresh y FileAccessGuard la valida. En la app
 * nativa nada de eso se cumple:
 *   · la app vive en capacitor://localhost, así que la ruta relativa apunta a
 *     la propia app y no al servidor del cliente;
 *   · no hay cookie de refresh (la sesión nativa va en el Keychain).
 * Por eso ahí la imagen se pide con apiClient —que sí lleva el Bearer y la
 * dirección del servidor elegido— y se muestra como blob local.
 */

const PREFIJO_API = '/api/v1';

/** ¿Esta URL es un archivo protegido que hay que pedir con apiClient? */
export function necesitaDescarga(url: string | null | undefined, nativo: boolean, servidorPropio: boolean): boolean {
  if (!url || !url.startsWith(`${PREFIJO_API}/`)) return false;
  return nativo || servidorPropio;
}

/**
 * Devuelve la URL lista para un <img>: la misma en la web, un blob: en la app
 * nativa (o con servidor elegido a mano). `undefined` mientras baja o si falla,
 * para que la pantalla muestre su respaldo en vez de un ícono roto.
 */
export function useArchivoProtegido(url: string | null | undefined): string | undefined {
  const descargar = necesitaDescarga(url, Capacitor.isNativePlatform(), servidorPersonalizado());
  const [blobUrl, setBlobUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!descargar || !url) return;
    let vigente = true;
    let creada: string | undefined;
    apiClient
      .get<Blob>(url.slice(PREFIJO_API.length), { responseType: 'blob' })
      .then((r) => {
        if (!vigente) return;
        creada = URL.createObjectURL(r.data);
        setBlobUrl(creada);
      })
      .catch(() => {
        if (vigente) setBlobUrl(undefined);
      });
    return () => {
      vigente = false;
      if (creada) URL.revokeObjectURL(creada);
      setBlobUrl(undefined);
    };
  }, [descargar, url]);

  if (!url) return undefined;
  return descargar ? blobUrl : url;
}

/** <img> que entiende archivos protegidos. Mismas props que un <img>. */
export function ImagenProtegida({ src, ...props }: React.ImgHTMLAttributes<HTMLImageElement>) {
  const final = useArchivoProtegido(src);
  if (!final) return null;
  return <img src={final} {...props} />;
}
