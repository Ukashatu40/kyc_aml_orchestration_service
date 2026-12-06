// src/application/use-cases/get-system-health.use-case.ts
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { VendorType } from '../ports/kyc-vendor.port';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';

export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY';

export interface DependencyHealth {
  status: 'UP' | 'DOWN';
  latencyMs?: number;
}

export interface VendorHealthDetail {
  status: 'UP' | 'DOWN';
  circuitBreaker: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  latencyMs?: number;
  error?: string;
}

export interface SystemHealthReport {
  status: HealthStatus;
  timestamp: string;
  /** 'simulated' when vendors are in-process stand-ins; 'placeholder' when real vendor transports are not built (calls fail). Never 'live' — no real integrations exist. */
  vendorMode: string;
  dependencies: {
    database: DependencyHealth;
    vendors: Record<string, VendorHealthDetail>;
  };
}

// Derived from the enum, not a hand-maintained list: a newly added vendor
// (as BVN and NIN were) must never be silently absent from health output.
const ALL_VENDOR_TYPES: VendorType[] = Object.values(VendorType);

/**
 * Per the spec's Health Check Design (p.50): HEALTHY = all dependencies
 * UP; DEGRADED = one or more vendors DOWN but core database UP;
 * UNHEALTHY = database DOWN. This endpoint is deliberately public — the
 * spec explicitly notes it's used by load balancers and monitoring
 * systems, which don't carry a JWT.
 */
export class GetSystemHealthUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly vendorFactory: VendorAdapterFactory,
    private readonly vendorMode: string = 'placeholder',
  ) {}

  async execute(): Promise<SystemHealthReport> {
    const database = await this.checkDatabase();
    const vendors = await this.checkVendors();

    const anyVendorDown = Object.values(vendors).some((v) => v.status === 'DOWN');
    let status: HealthStatus;
    if (database.status === 'DOWN') {
      status = 'UNHEALTHY';
    } else if (anyVendorDown) {
      status = 'DEGRADED';
    } else {
      status = 'HEALTHY';
    }

    return {
      status,
      timestamp: new Date().toISOString(),
      vendorMode: this.vendorMode,
      dependencies: { database, vendors },
    };
  }

  async executeVendorsOnly(): Promise<Record<string, VendorHealthDetail>> {
    return this.checkVendors();
  }

  private async checkDatabase(): Promise<DependencyHealth> {
    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'UP', latencyMs: Date.now() - start };
    } catch {
      return { status: 'DOWN' };
    }
  }

  private async checkVendors(): Promise<Record<string, VendorHealthDetail>> {
    const result: Record<string, VendorHealthDetail> = {};
    for (const vendorType of ALL_VENDOR_TYPES) {
      const start = Date.now();
      try {
        if (!this.vendorFactory.isEnabled(vendorType)) {
          result[vendorType.toLowerCase()] = { status: 'DOWN', circuitBreaker: 'OPEN' };
          continue;
        }
        const adapter = this.vendorFactory.getAdapter(vendorType);
        const health = await adapter.getHealthStatus();
        result[vendorType.toLowerCase()] = {
          status: health.isHealthy ? 'UP' : 'DOWN',
          circuitBreaker: health.circuitBreakerState,
          latencyMs: Date.now() - start,
        };
      } catch (err) {
        // Distinguish "the circuit breaker is genuinely open" from "the
        // adapter couldn't even be constructed" (e.g. missing
        // credentials) — the latter is a config/wiring problem, not a
        // vendor-availability problem, and reporting it as circuitBreaker:
        // 'OPEN' would mislead an operator into thinking the vendor
        // itself is unreachable rather than that local setup is
        // incomplete. Falls back to the circuit breaker's actual current
        // state where that's independently obtainable (it doesn't
        // require credentials to exist, only the vendors.yml config
        // entry), and only reports 'OPEN' as a last resort.
        const cbState = this.tryGetCircuitBreakerState(vendorType);
        result[vendorType.toLowerCase()] = {
          status: 'DOWN',
          circuitBreaker: cbState,
          error: err instanceof Error ? err.message : 'unknown error',
        };
      }
    }
    return result;
  }

  private tryGetCircuitBreakerState(vendorType: VendorType): 'CLOSED' | 'OPEN' | 'HALF_OPEN' {
    try {
      return this.vendorFactory.getCircuitBreaker(vendorType).getState();
    } catch {
      return 'OPEN'; // truly unresolvable — no config entry at all for this vendor type
    }
  }
}
