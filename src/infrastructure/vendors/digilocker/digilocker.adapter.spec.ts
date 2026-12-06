// src/infrastructure/vendors/digilocker/digilocker.adapter.spec.ts
import { DigilockerAdapter } from './digilocker.adapter';
import { DigilockerHttpClient } from './digilocker-http-client.interface';
import { CircuitBreaker } from '../circuit-breaker';
import {
  InternalErrorCategory,
  VendorType,
  VerificationContext,
  WebhookPayload,
} from '../../../application/ports/kyc-vendor.port';
import { KycTier } from '../../../domain/value-objects/kyc-tier.enum';
import { DocumentType } from '../../../domain/value-objects/document-type.enum';
import { RetryPolicy } from '../retry.util';
import { describe, it, expect } from '@jest/globals';

const cbConfig = {
  vendorType: 'DIGILOCKER',
  failureThresholdPercent: 50,
  rollingWindowMs: 60_000,
  minimumRequestsInWindow: 100,
  openStateTimeoutMs: 30_000,
};

// Same shape/semantics as DIGILOCKER_DOCUMENT_FETCH_RETRY (3 retries,
// exponential backoff) but millisecond-scale delays so the suite runs fast
// and deterministically instead of depending on Jest's timeout budget.
const FAST_RETRY_POLICY: RetryPolicy = {
  maxRetries: 3,
  initialDelayMs: 1,
  backoffMultiplier: 2,
  maxDelayMs: 8,
  jitterMaxMs: 1,
};

function makeMockClient(overrides: Partial<DigilockerHttpClient> = {}): DigilockerHttpClient {
  return {
    exchangeAuthCode: jest.fn(),
    refreshAccessToken: jest.fn(),
    revokeToken: jest.fn(),
    fetchDocument: jest.fn(),
    getConsentStatus: jest.fn(),
    ...overrides,
  };
}

function makeAdapter(client: DigilockerHttpClient) {
  return new DigilockerAdapter(
    client,
    { clientId: 'test-client', sandbox: true },
    new CircuitBreaker(cbConfig),
    FAST_RETRY_POLICY,
  );
}

const baseContext: VerificationContext = {
  customerId: 'cust-001',
  requestId: 'req-001',
  tier: KycTier.MINIMUM,
  documentType: DocumentType.AADHAAR,
  metadata: {},
};

const minimalWebhookPayload: WebhookPayload = {
  vendorType: VendorType.DIGILOCKER,
  eventId: 'evt-001',
  eventType: 'unknown',
  signature: '',
  rawBody: Buffer.from('{}'),
  headers: {},
};

describe('DigilockerAdapter', () => {
  describe('initiateVerification', () => {
    it('returns an async initiation result with a reference ID', async () => {
      const adapter = makeAdapter(makeMockClient());
      const result = await adapter.initiateVerification(baseContext);
      expect(result.isAsync).toBe(true);
      expect(result.vendorReferenceId).toMatch(/^dgl-/);
    });
  });

  describe('checkStatus', () => {
    it('maps GRANTED consent to IN_PROGRESS', async () => {
      const client = makeMockClient({
        getConsentStatus: jest.fn().mockResolvedValue('GRANTED'),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      const status = await adapter.checkStatus(vendorReferenceId);
      expect(status.status).toBe('IN_PROGRESS');
    });

    it('maps DENIED consent to FAILED', async () => {
      const client = makeMockClient({
        getConsentStatus: jest.fn().mockResolvedValue('DENIED'),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      const status = await adapter.checkStatus(vendorReferenceId);
      expect(status.status).toBe('FAILED');
    });

    it('throws NOT_FOUND for an unknown reference ID', async () => {
      const adapter = makeAdapter(makeMockClient());
      await expect(adapter.checkStatus('nonexistent')).rejects.toMatchObject({
        category: InternalErrorCategory.NOT_FOUND,
      });
    });
  });

  describe('fetchResult — happy path', () => {
    it('fetches and normalises a document with a valid signature', async () => {
      const client = makeMockClient({
        fetchDocument: jest.fn().mockResolvedValue({
          documentType: DocumentType.AADHAAR,
          base64Content: 'ZGF0YQ==',
          pkcs7Signature: 'valid-signature-bytes',
          extractedFields: {
            name: 'Test Customer',
            dateOfBirth: '1990-01-01',
            documentNumber: '1234-5678-9012',
          },
        }),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      const result = await adapter.fetchResult(vendorReferenceId);
      expect(result.success).toBe(true);
      expect(result.normalisedData.name).toBe('Test Customer');
    });

    it('rejects with VALIDATION_ERROR when documentType is missing from context', async () => {
      const adapter = makeAdapter(makeMockClient());
      const { vendorReferenceId } = await adapter.initiateVerification({
        ...baseContext,
        documentType: undefined,
      });
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        category: InternalErrorCategory.VALIDATION_ERROR,
      });
    });

    it('rejects when PKCS#7 signature is empty (fails validation stub)', async () => {
      const client = makeMockClient({
        fetchDocument: jest.fn().mockResolvedValue({
          documentType: DocumentType.AADHAAR,
          base64Content: 'ZGF0YQ==',
          pkcs7Signature: '',
          extractedFields: { name: 'X', dateOfBirth: '1990-01-01', documentNumber: '123' },
        }),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        category: InternalErrorCategory.VALIDATION_ERROR,
        vendorErrorCode: 'invalid-signature',
      });
    });
  });

  describe('error code mapping — each category', () => {
    it('maps consent-expired to VALIDATION_ERROR, non-retryable', async () => {
      const client = makeMockClient({
        fetchDocument: jest.fn().mockRejectedValue({ code: 'consent-expired' }),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        category: InternalErrorCategory.VALIDATION_ERROR,
        retryable: false,
      });
    });

    it('maps document-not-found to NOT_FOUND, non-retryable', async () => {
      const client = makeMockClient({
        fetchDocument: jest.fn().mockRejectedValue({ code: 'document-not-found' }),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        category: InternalErrorCategory.NOT_FOUND,
        retryable: false,
      });
    });

    it('maps rate-limited to RATE_LIMITED, retryable', async () => {
      const fetchDocument = jest
        .fn()
        .mockRejectedValueOnce({ code: 'rate-limited' })
        .mockResolvedValueOnce({
          documentType: DocumentType.AADHAAR,
          base64Content: 'x',
          pkcs7Signature: 'sig',
          extractedFields: { name: 'X', dateOfBirth: '1990-01-01', documentNumber: '1' },
        });
      const client = makeMockClient({ fetchDocument });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      const result = await adapter.fetchResult(vendorReferenceId);
      expect(result.success).toBe(true);
      expect(fetchDocument).toHaveBeenCalledTimes(2); // retried once and succeeded
    });

    it('maps service-unavailable to VENDOR_UNAVAILABLE, retryable', async () => {
      const client = makeMockClient({
        fetchDocument: jest.fn().mockRejectedValue({ code: 'service-unavailable' }),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        category: InternalErrorCategory.VENDOR_UNAVAILABLE,
        retryable: true,
      });
    });

    it('falls back to VENDOR_ERROR for unmapped codes', async () => {
      const client = makeMockClient({
        fetchDocument: jest.fn().mockRejectedValue({ code: 'some-unmapped-code' }),
      });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        category: InternalErrorCategory.VENDOR_ERROR,
      });
    });
  });

  describe('retry behaviour', () => {
    it('exhausts retries and surfaces the final error after maxRetries', async () => {
      const fetchDocument = jest.fn().mockRejectedValue({ code: 'rate-limited' });
      const client = makeMockClient({ fetchDocument });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toMatchObject({
        vendorErrorCode: 'rate-limited',
      });
      // initial attempt + 3 retries = 4 calls
      expect(fetchDocument).toHaveBeenCalledTimes(4);
    });

    it('does not retry non-retryable errors', async () => {
      const fetchDocument = jest.fn().mockRejectedValue({ code: 'document-not-found' });
      const client = makeMockClient({ fetchDocument });
      const adapter = makeAdapter(client);
      const { vendorReferenceId } = await adapter.initiateVerification(baseContext);
      await expect(adapter.fetchResult(vendorReferenceId)).rejects.toBeDefined();
      expect(fetchDocument).toHaveBeenCalledTimes(1);
    });
  });

  describe('handleCallback — no webhook support', () => {
    it('always returns processed:false since Digilocker has no webhooks', async () => {
      const adapter = makeAdapter(makeMockClient());
      const result = await adapter.handleCallback(minimalWebhookPayload);
      expect(result.processed).toBe(false);
      expect(result.wasDuplicate).toBe(false);
    });
  });

  describe('getHealthStatus', () => {
    it('reports healthy when circuit is CLOSED', async () => {
      const adapter = makeAdapter(makeMockClient());
      const health = await adapter.getHealthStatus();
      expect(health.isHealthy).toBe(true);
      expect(health.circuitBreakerState).toBe('CLOSED');
    });
  });
});
