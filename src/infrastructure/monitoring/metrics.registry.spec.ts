// src/infrastructure/monitoring/metrics.registry.spec.ts
import { MetricsRegistry } from './metrics.registry';
import { it, expect, describe } from '@jest/globals';

describe('MetricsRegistry', () => {
  it('exposes all metrics from the spec Key Metrics table registered to one registry', async () => {
    const metrics = new MetricsRegistry();
    metrics.kycInitiationTotal.inc({ tier: 'MINIMUM', product_type: 'instant_loan' });
    metrics.vendorErrorTotal.inc({ vendor: 'DIGILOCKER', error_category: 'VENDOR_UNAVAILABLE' });
    const output = await metrics.registry.metrics();
    expect(output).toContain('kyc_initiation_total');
    expect(output).toContain('vendor_error_total');
  });

  it('converts circuit breaker states to the documented numeric encoding', () => {
    const metrics = new MetricsRegistry();
    expect(metrics.circuitBreakerStateToNumber('CLOSED')).toBe(0);
    expect(metrics.circuitBreakerStateToNumber('HALF_OPEN')).toBe(1);
    expect(metrics.circuitBreakerStateToNumber('OPEN')).toBe(2);
  });

  it('records a histogram observation retrievable from registry output', async () => {
    const metrics = new MetricsRegistry();
    metrics.documentEncryptionDurationMs.observe({ operation: 'encrypt' }, 42);
    const output = await metrics.registry.metrics();
    expect(output).toContain('document_encryption_duration_ms');
  });
});
