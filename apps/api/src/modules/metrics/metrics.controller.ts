import { Controller, Get, Res, UseGuards, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import { Response } from 'express';
import { MetricsService } from './metrics.service';
import { MetricsTokenGuard } from './metrics-token.guard';
import { Public } from '../../common/decorators/public.decorator';

@ApiTags('Metrics')
@Controller({ path: 'metrics', version: VERSION_NEUTRAL })
export class MetricsController {
  constructor(private readonly service: MetricsService) {}

  @Get()
  @Public() // Omite el JwtAuthGuard global; se protege con token estático.
  @UseGuards(MetricsTokenGuard)
  @ApiOperation({ summary: 'Métricas en formato Prometheus (requiere METRICS_TOKEN)' })
  @ApiProduces('text/plain')
  @ApiOkResponse({ description: 'Exposición de métricas en formato texto Prometheus (OpenMetrics)' })
  async metrics(@Res() res: Response) {
    res.setHeader('Content-Type', this.service.contentType());
    res.send(await this.service.metrics());
  }
}
