import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MetricsService } from './metrics.service';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const start = process.hrtime.bigint();
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    // Usa el patrón de ruta (no la URL con IDs) para evitar explosión de cardinalidad
    const route: string = req.route?.path ?? req.originalUrl?.split('?')[0] ?? 'unknown';
    const method: string = req.method;

    const record = () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      this.metrics.observe(method, route, res.statusCode, seconds);
    };

    return next.handle().pipe(tap({ next: record, error: record }));
  }
}
