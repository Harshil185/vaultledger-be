import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { MetricsService } from './metrics.service.js';

@ApiTags('Observability & Audit')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Get()
  @ApiOperation({ summary: 'Expose Prometheus metrics (latency histograms, transfer counters, outbox lag)' })
  @ApiProduces('text/plain')
  async getMetrics(@Res() res: Response) {
    const { contentType, body } = await this.metricsService.renderMetrics();
    res.setHeader('Content-Type', contentType);
    return res.send(body);
  }
}