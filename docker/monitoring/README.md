# Observabilidad y escalabilidad — FASE 4 (cards 84/85)

> **Estado:** los manifiestos están listos pero **no se pueden desplegar en el
> servidor actual** porque el usuario `dev` no tiene Docker ni permisos root.
> Lo único que ya corre hoy es el endpoint de métricas de la API.

## Lo que SÍ está activo hoy

La API expone métricas Prometheus en texto plano:

```
GET http://89.117.146.226:3000/metrics
```

Incluye métricas por defecto de Node.js (CPU, memoria, heap, event loop, GC) más
contadores propios:

- `http_requests_total{method,route,status}`
- `http_request_duration_seconds{method,route,status}` (histograma)

Implementado con `prom-client` en `apps/api/src/modules/metrics/`.

## Stack de monitoreo (card 84) — requiere Docker

`docker/monitoring/docker-compose.monitoring.yml` levanta:

| Servicio   | Puerto | Rol                                |
|------------|--------|------------------------------------|
| Prometheus | 9090   | Scrapea `/metrics` de la API       |
| Grafana    | 3001   | Dashboards (datasources auto-prov.)|
| Loki       | 3100   | Almacén de logs                    |
| Promtail   | 9080   | Envía los logs de PM2 a Loki       |

```bash
cd docker/monitoring
docker compose -f docker-compose.monitoring.yml up -d
```

## k3s / Kubernetes (card 85) — requiere clúster

`k8s/agrotech.yaml` define namespace, Deployments (api x2 + web x2), Services,
Ingress (Traefik), HPA (autoescala la API por CPU) y anotaciones de scrape.

```bash
kubectl apply -f k8s/agrotech.yaml
```

Antes hay que construir y publicar las imágenes `agrotech/api` y `agrotech/web`.

## Para desplegar de verdad

Hace falta uno de:
1. Un host con Docker (y permisos) → usar el compose de monitoreo.
2. Un clúster k3s → aplicar los manifiestos de `k8s/`.

Mientras tanto, el endpoint `/metrics` ya permite que cualquier Prometheus
externo recoja las métricas de la API sin cambios adicionales.
