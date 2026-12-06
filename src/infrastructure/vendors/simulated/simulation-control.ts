// src/infrastructure/vendors/simulated/simulation-control.ts

/** Vendor keys as used in /health and the simulation endpoint (lowercase VendorType). */
export const SIMULATED_VENDOR_KEYS = [
  'digilocker',
  'ckyc',
  'video_kyc',
  'aml_screening',
  'bvn',
  'nin',
] as const;
export type SimulatedVendorKey = (typeof SIMULATED_VENDOR_KEYS)[number];

/** Retryable error code each vendor's error map already classifies as a transient outage. */
const OUTAGE_CODE: Record<SimulatedVendorKey, string> = {
  digilocker: 'service-unavailable',
  ckyc: 'timeout',
  video_kyc: 'poor-connectivity',
  aml_screening: 'service-degraded',
  bvn: 'service-unavailable',
  nin: 'service-unavailable',
};

/**
 * Lets a demo switch a simulated vendor "down" and back up, to show the
 * outage behaviour live (requests wait on the vendor instead of being
 * rejected, then complete after a retry). Process-local and non-persistent.
 */
export class SimulationControl {
  private readonly down = new Set<SimulatedVendorKey>();

  setDown(vendor: SimulatedVendorKey, isDown: boolean): void {
    if (isDown) this.down.add(vendor);
    else this.down.delete(vendor);
  }

  downVendors(): SimulatedVendorKey[] {
    return [...this.down];
  }

  /** Throws the vendor's own transient-outage error when that vendor is switched down. */
  assertUp(vendor: SimulatedVendorKey): void {
    if (this.down.has(vendor)) {
      const err = new Error(`Simulated outage: ${vendor}`) as Error & { code: string };
      err.code = OUTAGE_CODE[vendor];
      throw err;
    }
  }
}
