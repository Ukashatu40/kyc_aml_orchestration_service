// src/infrastructure/vendors/bvn/bvn-error-map.ts
import { InternalErrorCategory } from '../../../application/ports/kyc-vendor.port';

interface VendorErrorMapping {
  category: InternalErrorCategory;
  retryable: boolean;
  action: string;
}

/**
 * NIBSS does not publish a public per-code error taxonomy the way the
 * project's original four vendors' spec tables did — these are
 * illustrative, representative codes covering the same failure shapes
 * (not-found, validation, rate-limit, outage) every one of this project's
 * other vendor error maps handles, following the same
 * enumerated-subset-plus-default-fallback pattern as
 * digilocker-error-map.ts.
 */
export const BVN_ERROR_MAP: Record<string, VendorErrorMapping> = {
  'bvn-not-found': {
    category: InternalErrorCategory.NOT_FOUND,
    retryable: false,
    action: 'Ask customer to re-enter their BVN or use an alternative identity check',
  },
  'invalid-bvn-format': {
    category: InternalErrorCategory.VALIDATION_ERROR,
    retryable: false,
    action: 'Reject at input validation — BVN must be 11 digits',
  },
  'rate-limited': {
    category: InternalErrorCategory.RATE_LIMITED,
    retryable: true,
    action: 'Backoff and retry after cooldown',
  },
  'service-unavailable': {
    category: InternalErrorCategory.VENDOR_UNAVAILABLE,
    retryable: true,
    action: 'Circuit breaker evaluation',
  },
};

export const BVN_DEFAULT_MAPPING: VendorErrorMapping = {
  category: InternalErrorCategory.VENDOR_ERROR,
  retryable: false,
  action: 'Log and escalate — unmapped BVN verification error code',
};

export function mapBvnError(vendorCode: string): VendorErrorMapping {
  return BVN_ERROR_MAP[vendorCode] ?? BVN_DEFAULT_MAPPING;
}
