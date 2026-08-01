# ⚠️ Manifiestos k8s — REFERENCIA, NO el despliegue real

El despliegue de producción **actual** es **PM2 nativo** (ver `ecosystem.config.cjs`
y `scripts/deploy.sh`), no Kubernetes. Estos manifiestos son una referencia
arquitectónica y **no están listos para aplicar tal cual**. Antes de usarlos hay que:

- **Construir y publicar imágenes**: `agrotech.yaml` referencia `agrotech/api:latest`
  y `agrotech/web:latest`, que no existen en ningún registry.
- **Corregir nombres de variables**: usa `JWT_SECRET`, pero el código espera
  `JWT_ACCESS_SECRET` **y** `JWT_REFRESH_SECRET` (distintos y >= 32 chars). Faltan
  además `REDIS_URL`, `COOKIE_SECURE`, `METRICS_TOKEN`, `UPLOADS_DIR` (con volumen
  persistente para las fotos/firmas de peritajes).
- **Secretos reales**: reemplazar los placeholder `CHANGE_ME` por un gestor de
  secretos (SealedSecrets / External Secrets), nunca en claro.
- **Probes**: apuntar liveness/readiness a `GET /healthz` (DB + Redis), no a
  `/metrics` (que ahora requiere `METRICS_TOKEN`).
- **TLS**: terminar TLS en el ingress y poner `COOKIE_SECURE=true`.

`docker/docker-compose.dev.yml` sí es válido para **desarrollo local** (Postgres,
Redis, MinIO, mailpit), no para producción.
