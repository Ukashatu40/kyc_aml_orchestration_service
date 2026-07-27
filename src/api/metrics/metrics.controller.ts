// src/api/metrics/metrics.controller.ts
import { Controller, Get, Header } from '@nestjs/common';
import { ApiExcludeEndpoint } from '@nestjs/swagger';
import { MetricsRegistry } from '../../infrastructure/monitoring/metrics.registry';
import { Public } from '../auth/public.decorator';

/**
 * Prometheus scrape endpoint — @Public() since Prometheus servers don't
 * carry a JWT, matching the same reasoning as /api/v1/health.
 * @ApiExcludeEndpoint() keeps this out of the OpenAPI/Swagger doc, since
 * it's an operational endpoint, not part of the application's API surface.
 */
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsRegistry) {}

  @Get()
  @Public()
  @ApiExcludeEndpoint()
  @Header('Content-Type', 'text/plain')
  async getMetrics(): Promise<string> {
    return this.metrics.registry.metrics();
  }
}
