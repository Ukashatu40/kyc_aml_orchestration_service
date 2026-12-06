// src/application/use-cases/get-system-health.use-case.spec.ts
import { GetSystemHealthUseCase } from './get-system-health.use-case';
import { VendorType } from '../ports/kyc-vendor.port';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { it, describe, expect } from '@jest/globals';

function makePrisma(dbUp = true): PrismaService {
  return {
    $queryRaw: dbUp
      ? jest.fn().mockResolvedValue([{ '?column?': 1 }])
      : jest.fn().mockRejectedValue(new Error('down')),
  } as unknown as PrismaService;
}

function makeVendorFactory(
  overrides: {
    isEnabled?: (t: VendorType) => boolean;
    getAdapter?: (t: VendorType) => unknown;
  } = {},
): VendorAdapterFactory {
  return {
    isEnabled: overrides.isEnabled ?? (() => true),
    getAdapter:
      overrides.getAdapter ??
      ((type: VendorType) => ({
        getHealthStatus: jest
          .fn()
          .mockResolvedValue({ vendorType: type, isHealthy: true, circuitBreakerState: 'CLOSED' }),
      })),
  } as unknown as VendorAdapterFactory;
}

describe('GetSystemHealthUseCase', () => {
  it('reports HEALTHY when database and all vendors are up', async () => {
    const useCase = new GetSystemHealthUseCase(makePrisma(true), makeVendorFactory());
    const report = await useCase.execute();
    expect(report.status).toBe('HEALTHY');
    expect(report.dependencies.database.status).toBe('UP');
  });

  it('reports UNHEALTHY when the database is down, regardless of vendor status', async () => {
    const useCase = new GetSystemHealthUseCase(makePrisma(false), makeVendorFactory());
    const report = await useCase.execute();
    expect(report.status).toBe('UNHEALTHY');
  });

  it('reports DEGRADED when database is up but a vendor circuit is open', async () => {
    const factory = makeVendorFactory({
      getAdapter: (type) => ({
        getHealthStatus: jest.fn().mockResolvedValue({
          vendorType: type,
          isHealthy: type !== VendorType.DIGILOCKER,
          circuitBreakerState: type === VendorType.DIGILOCKER ? 'OPEN' : 'CLOSED',
        }),
      }),
    });
    const useCase = new GetSystemHealthUseCase(makePrisma(true), factory);
    const report = await useCase.execute();
    expect(report.status).toBe('DEGRADED');
    expect(report.dependencies.vendors.digilocker.status).toBe('DOWN');
  });

  it('treats a disabled vendor as DOWN without throwing', async () => {
    const factory = makeVendorFactory({ isEnabled: (t) => t !== VendorType.CKYC });
    const useCase = new GetSystemHealthUseCase(makePrisma(true), factory);
    const report = await useCase.execute();
    expect(report.dependencies.vendors.ckyc.status).toBe('DOWN');
    expect(report.status).toBe('DEGRADED');
  });

  it('treats a vendor whose getHealthStatus throws as DOWN rather than propagating the error', async () => {
    const factory = makeVendorFactory({
      getAdapter: () => ({ getHealthStatus: jest.fn().mockRejectedValue(new Error('boom')) }),
    });
    const useCase = new GetSystemHealthUseCase(makePrisma(true), factory);
    const report = await useCase.execute();
    expect(Object.values(report.dependencies.vendors).every((v) => v.status === 'DOWN')).toBe(true);
    expect(report.status).toBe('DEGRADED');
  });

  it('executeVendorsOnly returns just the vendor detail map', async () => {
    const useCase = new GetSystemHealthUseCase(makePrisma(true), makeVendorFactory());
    const vendors = await useCase.executeVendorsOnly();
    expect(Object.keys(vendors)).toEqual(
      expect.arrayContaining(['digilocker', 'ckyc', 'video_kyc', 'aml_screening', 'bvn', 'nin']),
    );
  });

  it('reports the real circuit breaker state (not hardcoded OPEN) when adapter construction fails for a reason unrelated to the circuit', async () => {
    const factory = {
      isEnabled: () => true,
      getAdapter: jest.fn().mockImplementation(() => {
        throw new Error('Missing required environment variable X');
      }),
      getCircuitBreaker: jest.fn().mockReturnValue({ getState: () => 'CLOSED' }),
    } as unknown as VendorAdapterFactory;
    const useCase = new GetSystemHealthUseCase(makePrisma(true), factory);
    const report = await useCase.execute();
    expect(report.dependencies.vendors.digilocker.status).toBe('DOWN');
    expect(report.dependencies.vendors.digilocker.circuitBreaker).toBe('CLOSED'); // real state, not a lie
    expect(report.dependencies.vendors.digilocker.error).toContain(
      'Missing required environment variable',
    );
  });
});
