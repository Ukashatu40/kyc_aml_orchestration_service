// src/infrastructure/vendors/nin/nin.adapter.ts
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
import { mapNinError } from './nin-error-map';
import { NinHttpClient } from './nin-http-client.interface';
import { NinVerificationResponse } from './nin.types';

/**
 * KycVendorPort implementation for NIMC NIN (National Identification
 * Number) lookup — the second identity-check building block of Nigeria's
 * CBN Tiered KYC framework (see cbn-tier-selector.ts). Structurally
 * identical to BvnAdapter: a single synchronous REST lookup, no
 * OAuth/consent flow, no webhook model.
 */
export class NinAdapter implements KycVendorPort {
  private readonly results = new Map<string, NinVerificationResponse>();

  constructor(
    private readonly httpClient: NinHttpClient,
    private readonly circuitBreaker: CircuitBreaker,
    private readonly retryPolicy: RetryPolicy = BVN_NIN_VERIFY_RETRY,
  ) {}

  async initiateVerification(context: VerificationContext): Promise<VendorInitiationResult> {
    const nin = this.extractNin(context);
    return this.circuitBreaker.execute(async () => {
      return retryWithBackoff(
        async () => {
          try {
            const response = await this.httpClient.verifyNin(nin);
            const referenceId = `nin-${randomUUID()}`;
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
    // rejected Promise, not a synchronous throw out of a non-async function.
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
          nin: result.nin,
          fullName: result.fullName,
          dateOfBirth: result.dateOfBirth,
          phoneNumber: result.phoneNumber,
        },
      };
    });
  }

  handleCallback(payload: WebhookPayload): Promise<CallbackProcessingResult> {
    // NIMC NIN lookup has no webhook model — kept only to satisfy
    // KycVendorPort's shared signature, same as Digilocker/BVN.
    void payload;
    return Promise.resolve({ processed: false, wasDuplicate: false });
  }

  getHealthStatus(): Promise<VendorHealthStatus> {
    return Promise.resolve({
      vendorType: VendorType.NIN,
      isHealthy: this.circuitBreaker.getState() === 'CLOSED',
      circuitBreakerState: this.circuitBreaker.getState(),
    });
  }

  private extractNin(context: VerificationContext): string {
    const nin = context.metadata.nin;
    if (typeof nin !== 'string' || !/^\d{11}$/.test(nin)) {
      throw new VendorNormalisedError(
        InternalErrorCategory.VALIDATION_ERROR,
        false,
        'invalid-nin-format',
        VendorType.NIN,
        'VerificationContext.metadata.nin must be an 11-digit NIN',
      );
    }
    return nin;
  }

  private requireResult(referenceId: string): NinVerificationResponse {
    const result = this.results.get(referenceId);
    if (!result) {
      throw new VendorNormalisedError(
        InternalErrorCategory.NOT_FOUND,
        false,
        'session-not-found',
        VendorType.NIN,
        `No NIN verification result found for reference ${referenceId}`,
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
    const mapping = mapNinError(vendorCode);
    return new VendorNormalisedError(
      mapping.category,
      mapping.retryable,
      vendorCode,
      VendorType.NIN,
      `NIN verification error [${vendorCode}]: ${mapping.action}`,
    );
  }

  private extractVendorCode(err: unknown): string {
    if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
      return err.code;
    }
    return 'unknown-error';
  }
}
