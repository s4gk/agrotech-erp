import { Controller, Get, Inject, ServiceUnavailableException, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import Redis from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CLIENT } from '../../config/redis.module';
import { Public } from '../decorators/public.decorator';

/**
 * Liveness/readiness real de infraestructura (NO confundir con HealthModule, que
 * es salud veterinaria). Verifica conectividad a Postgres y Redis. Para probes
 * de PM2/k8s/uptime. Público (no expone datos sensibles).
 */
@ApiTags('Health')
@Controller({ path: 'healthz', version: VERSION_NEUTRAL })
export class HealthCheckController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Healthcheck de infraestructura (DB + Redis)' })
  async check() {
    const result = { status: 'ok', db: 'ok', redis: 'ok', timestamp: new Date().toISOString() };

    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      result.db = 'down';
      result.status = 'error';
    }

    try {
      await this.redis.ping();
    } catch {
      result.redis = 'down';
      result.status = 'error';
    }

    if (result.status !== 'ok') throw new ServiceUnavailableException(result);
    return result;
  }
}
