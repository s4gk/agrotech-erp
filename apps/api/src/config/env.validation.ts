/**
 * Validación de variables de entorno al arranque. Si falta algo crítico o un
 * secreto es débil, el proceso falla de inmediato (fail-fast) en vez de explotar
 * a mitad de runtime con un `getOrThrow` perdido.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];

  const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  for (const key of required) {
    if (!config[key] || String(config[key]).trim() === '') {
      errors.push(`Falta la variable de entorno requerida: ${key}`);
    }
  }

  // Secretos JWT deben ser fuertes (>= 32 chars) y distintos entre sí.
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    const val = config[key] ? String(config[key]) : '';
    if (val && val.length < 32) {
      errors.push(`${key} es demasiado corto (< 32 caracteres); usa un secreto aleatorio fuerte.`);
    }
  }
  if (
    config.JWT_ACCESS_SECRET &&
    config.JWT_ACCESS_SECRET === config.JWT_REFRESH_SECRET
  ) {
    errors.push('JWT_ACCESS_SECRET y JWT_REFRESH_SECRET no deben ser iguales.');
  }

  // En producción la cookie debe ir segura salvo que se desactive explícitamente.
  if (config.NODE_ENV === 'production' && config.COOKIE_SECURE !== 'true') {
    // Aviso, no error: el despliegue actual es HTTP. Documentado en .env.example.
    console.warn(
      '[env] AVISO: NODE_ENV=production con COOKIE_SECURE!=true. ' +
        'Las cookies de sesión viajan sin el flag Secure (solo válido tras TLS).',
    );
  }

  if (errors.length > 0) {
    throw new Error(`Configuración de entorno inválida:\n  - ${errors.join('\n  - ')}`);
  }

  return config;
}
