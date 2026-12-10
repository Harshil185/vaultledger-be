import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';
import { MetricsService } from './metrics.service.js';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    // Avoid self-measuring /metrics scrapes
    if (req.path === '/metrics') {
      return next.handle();
    }

    const start = process.hrtime.bigint();
    const routePath = (req.route?.path as string | undefined) || req.path;

    return next.handle().pipe(
      tap({
        next: () => {
          const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
          this.metrics.observeHttpDuration(req.method, routePath, res.statusCode, durationSec);
        },
        error: (err: { status?: number }) => {
          const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
          this.metrics.observeHttpDuration(req.method, routePath, err?.status ?? 500, durationSec);
        },
      }),
    );
  }
}