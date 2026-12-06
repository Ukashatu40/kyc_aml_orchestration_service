// src/infrastructure/vendors/nin/nin-error-map.ts
import { InternalErrorCategory } from '../../../application/ports/kyc-vendor.port';

interface VendorErrorMapping {
  category: InternalErrorCategory;
  retryable: boolean;
  action: string;
}

/**
 * NIMC does not publish a public per-code error taxonomy — these are
 * illustrative, representative codes covering the same failure shapes as
 * every other vendor error map in this project, following the same
 * enumerated-subset-plus-default-fallback pattern (see bvn-error-map.ts).
 */
export const NIN_ERROR_MAP: Record<string, VendorErrorMapping> = {
  'nin-not-found': {
    category: InternalErrorCategory.NOT_FOUND,
    retryable: false,
    action: 'Ask customer to re-enter their NIN or use an alternative identity check',
  },
  'invalid-nin-format': {
    category: InternalErrorCategory.VALIDATION_ERROR,
    retryable: false,
    action: 'Reject at input validation — NIN must be 11 digits',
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

export const NIN_DEFAULT_MAPPING: VendorErrorMapping = {
  category: InternalErrorCategory.VENDOR_ERROR,
  retryable: false,
  action: 'Log and escalate — unmapped NIN verification error code',
};

export function mapNinError(vendorCode: string): VendorErrorMapping {
  return NIN_ERROR_MAP[vendorCode] ?? NIN_DEFAULT_MAPPING;
}
