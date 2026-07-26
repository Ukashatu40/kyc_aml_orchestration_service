// src/api/health/health.controller.ts
import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GetSystemHealthUseCase } from '../../application/use-cases/get-system-health.use-case';
import { Public } from '../auth/public.decorator';

/**
 * Both endpoints are @Public() per the spec's explicit note (p.50): "The
 * health check endpoint does not require authentication (it is used by
 * load balancers and monitoring systems)."
 */
@ApiTags('health')
@Controller('api/v1/health')
export class HealthController {
  constructor(
    @Inject('GetSystemHealthUseCase') private readonly getSystemHealth: GetSystemHealthUseCase,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'System health with vendor circuit-breaker states' })
  @ApiResponse({ status: 200 })
  async health() {
    return this.getSystemHealth.execute();
  }

  @Get('vendors')
  @Public()
  @ApiOperation({ summary: 'Detailed health status per vendor adapter' })
  @ApiResponse({ status: 200 })
  async vendors() {
    return this.getSystemHealth.executeVendorsOnly();
  }
}
