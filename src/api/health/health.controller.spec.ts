// src/api/health/health.controller.spec.ts
import { HealthController } from './health.controller';
import { it, expect, describe } from '@jest/globals';

describe('HealthController', () => {
  it('returns the full system health report', async () => {
    const useCase = {
      execute: jest.fn().mockResolvedValue({ status: 'HEALTHY' }),
      executeVendorsOnly: jest.fn(),
    };
    const controller = new HealthController(useCase as any);
    const result = await controller.health();
    expect(result.status).toBe('HEALTHY');
  });

  it('returns just the vendor health map', async () => {
    const useCase = {
      execute: jest.fn(),
      executeVendorsOnly: jest.fn().mockResolvedValue({ digilocker: { status: 'UP' } }),
    };
    const controller = new HealthController(useCase as any);
    const result = await controller.vendors();
    expect(result.digilocker.status).toBe('UP');
  });
});
