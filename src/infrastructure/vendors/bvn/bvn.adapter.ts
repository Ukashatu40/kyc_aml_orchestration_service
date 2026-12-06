// src/infrastructure/vendors/bvn/bvn.adapter.ts
import { randomUUID } from 'crypto';
import {
  CallbackProcessingResult,
  InternalErrorCategory,
  KycVendorPort,
  VendorHealthStatus,
  VendorInitiationResult,
  VendorStatusResult,
  VendorType,
  VendorVerificationResult,
  VerificationContext,
  WebhookPayload,
} from '../../../application/ports/kyc-vendor.port';
import { VendorNormalisedError } from '../../../application/ports/internal-error';
import { CircuitBreaker } from '../circuit-breaker';
import { BVN_NIN_VERIFY_RETRY, RetryPolicy, retryWithBackoff } from '../retry.util';
import { mapBvnError } from './bvn-error-map';
import { BvnHttpClient } from './bvn-http-client.interface';
import { BvnVerificationResponse } from './bvn.types';

/**
 * KycVendorPort implementation for NIBSS BVN (Bank Verification Number)
 * lookup — the Tier 1 building block of Nigeria's CBN Tiered KYC framework
 * (see cbn-tier-selector.ts). Unlike Digilocker's OAuth-consent flow, BVN
 * verification is a single synchronous REST lookup: `initiateVerification`
 * performs the real call immediately (isAsync: false) rather than deferring
 * work to `fetchResult`. No webhook model exists, same polling-only shape
 * as Digilocker.
 */
export class BvnAdapter implements KycVendorPort {
  private readonly results = new Map<string, BvnVerificationResponse>();

  constructor(
    private readonly httpClient: BvnHttpClient,
    private readonly circuitBreaker: CircuitBreaker,
    private readonly retryPolicy: RetryPolicy = BVN_NIN_VERIFY_RETRY,
  ) {}

  async initiateVerification(context: VerificationContext): Promise<VendorInitiationResult> {
    const bvn = this.extractBvn(context);
    return this.circuitBreaker.execute(async () => {
      return retryWithBackoff(
        async () => {
          try {
            const response = await this.httpClient.verifyBvn(bvn);
            const referenceId = `bvn-${randomUUID()}`;
            this.results.set(referenceId, response);
            return { vendorReferenceId: referenceId, isAsync: false };
          } catch (err) {
            throw this.normaliseError(err);
          }
        },
        this.retryPolicy,
        (err) => this.isRetryable(err),
      );
    });
  }

  checkStatus(referenceId: string): Promise<VendorStatusResult> {
    // Promise.resolve().then(...) rather than a plain synchronous body:
    // requireResult() can throw, and callers rely on that surfacing as a
    // rejected Promise (e.g. `.rejects.toMatchObject(...)` in the contract
    // test), not a synchronous throw out of a non-async function.
    return Promise.resolve().then(() => {
      const result = this.requireResult(referenceId);
      return {
        vendorReferenceId: referenceId,
        status: 'COMPLETED' as const,
        rawVendorStatus: result.matchStatus,
      };
    });
  }

  fetchResult(referenceId: string): Promise<VendorVerificationResult> {
    return Promise.resolve().then(() => {
      const result = this.requireResult(referenceId);
      return {
        vendorReferenceId: referenceId,
        success: result.matchStatus === 'MATCH',
        normalisedData: {
          bvn: result.bvn,
          fullName: result.fullName,
          dateOfBirth: result.dateOfBirth,
          phoneNumber: result.phoneNumber,
        },
      };
    });
  }

  handleCallback(payload: WebhookPayload): Promise<CallbackProcessingResult> {
    // NIBSS BVN lookup has no webhook model — kept only to satisfy
    // KycVendorPort's shared signature, same as Digilocker.
    void payload;
    return Promise.resolve({ processed: false, wasDuplicate: false });
  }

  getHealthStatus(): Promise<VendorHealthStatus> {
    return Promise.resolve({
      vendorType: VendorType.BVN,
      isHealthy: this.circuitBreaker.getState() === 'CLOSED',
      circuitBreakerState: this.circuitBreaker.getState(),
    });
  }

  private extractBvn(context: VerificationContext): string {
    const bvn = context.metadata.bvn;
    if (typeof bvn !== 'string' || !/^\d{11}$/.test(bvn)) {
      throw new VendorNormalisedError(
        InternalErrorCategory.VALIDATION_ERROR,
        false,
        'invalid-bvn-format',
        VendorType.BVN,
        'VerificationContext.metadata.bvn must be an 11-digit BVN',
      );
    }
    return bvn;
  }

  private requireResult(referenceId: string): BvnVerificationResponse {
    const result = this.results.get(referenceId);
    if (!result) {
      throw new VendorNormalisedError(
        InternalErrorCategory.NOT_FOUND,
        false,
        'session-not-found',
        VendorType.BVN,
        `No BVN verification result found for reference ${referenceId}`,
      );
    }
    return result;
  }

  private isRetryable(err: unknown): boolean {
    return err instanceof VendorNormalisedError ? err.retryable : false;
  }

  private normaliseError(err: unknown): VendorNormalisedError {
    if (err instanceof VendorNormalisedError) {
      return err;
    }
    const vendorCode = this.extractVendorCode(err);
    const mapping = mapBvnError(vendorCode);
    return new VendorNormalisedError(
      mapping.category,
      mapping.retryable,
      vendorCode,
      VendorType.BVN,
      `BVN verification error [${vendorCode}]: ${mapping.action}`,
    );
  }

  private extractVendorCode(err: unknown): string {
    if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
      return err.code;
    }
    return 'unknown-error';
  }
}
