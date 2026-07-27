// src/infrastructure/monitoring/monitoring.module.ts
import { Global, Module } from '@nestjs/common';
import { MetricsController } from '../../api/metrics/metrics.controller';
import { MetricsRegistry } from './metrics.registry';

/** @Global() — every use case across every feature module needs to record metrics, same reasoning as SharedInfrastructureModule. */
@Global()
@Module({
  controllers: [MetricsController],
  providers: [MetricsRegistry],
  exports: [MetricsRegistry],
})
export class MonitoringModule {}
