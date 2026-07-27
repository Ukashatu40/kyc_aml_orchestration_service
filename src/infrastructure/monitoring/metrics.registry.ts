// src/infrastructure/monitoring/metrics.registry.ts
import { Counter, Histogram, Gauge, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Central Prometheus metrics registry. Metric names/labels match the
 * spec's Key Metrics to Monitor table (p.49) exactly, so a real
 * Prometheus/Grafana deployment can scrape /metrics and build the
 * dashboards the spec describes without any relabeling.
 */
export class MetricsRegistry {
  readonly registry: Registry;

  readonly kycInitiationTotal: Counter;
  readonly kycCompletionDurationSeconds: Histogram;
  readonly kycStatusTransitionsTotal: Counter;
  readonly vendorRequestDurationSeconds: Histogram;
  readonly vendorErrorTotal: Counter;
  readonly circuitBreakerState: Gauge;
  readonly documentEncryptionDurationMs: Histogram;
  readonly auditEventsTotal: Counter;
  readonly auditChainVerificationResult: Counter;
  readonly amlScreeningMatchesTotal: Counter;
  readonly riskScoreRecalculationsTotal: Counter;
  readonly dataErasureRequestsTotal: Counter;
  readonly activeVerificationRequests: Gauge;
  readonly webhookProcessingDurationSeconds: Histogram;

  constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry }); // Node process metrics (memory, event loop lag, etc.) — a standard addition beyond the spec's own table

    this.kycInitiationTotal = new Counter({
      name: 'kyc_initiation_total',
      help: 'Total KYC verifications initiated',
      labelNames: ['tier', 'product_type'],
      registers: [this.registry],
    });
    this.kycCompletionDurationSeconds = new Histogram({
      name: 'kyc_completion_duration_seconds',
      help: 'KYC completion duration in seconds',
      labelNames: ['tier', 'outcome'],
      registers: [this.registry],
    });
    this.kycStatusTransitionsTotal = new Counter({
      name: 'kyc_status_transitions_total',
      help: 'Total state machine transitions',
      labelNames: ['from_state', 'to_state'],
      registers: [this.registry],
    });
    this.vendorRequestDurationSeconds = new Histogram({
      name: 'vendor_request_duration_seconds',
      help: 'Vendor call duration in seconds',
      labelNames: ['vendor', 'operation'],
      registers: [this.registry],
    });
    this.vendorErrorTotal = new Counter({
      name: 'vendor_error_total',
      help: 'Total vendor errors',
      labelNames: ['vendor', 'error_category'],
      registers: [this.registry],
    });
    this.circuitBreakerState = new Gauge({
      name: 'circuit_breaker_state',
      help: 'Circuit breaker state (0=CLOSED, 1=HALF_OPEN, 2=OPEN)',
      labelNames: ['vendor'],
      registers: [this.registry],
    });
    this.documentEncryptionDurationMs = new Histogram({
      name: 'document_encryption_duration_ms',
      help: 'Document encryption/decryption duration in ms',
      labelNames: ['operation'],
      buckets: [10, 25, 50, 100, 250, 500],
      registers: [this.registry],
    });
    this.auditEventsTotal = new Counter({
      name: 'audit_events_total',
      help: 'Total audit events recorded',
      labelNames: ['event_type', 'actor_type'],
      registers: [this.registry],
    });
    this.auditChainVerificationResult = new Counter({
      name: 'audit_chain_verification_result',
      help: 'Audit hash chain verification outcomes',
      labelNames: ['result'],
      registers: [this.registry],
    });
    this.amlScreeningMatchesTotal = new Counter({
      name: 'aml_screening_matches_total',
      help: 'Total AML screening matches by disposition',
      labelNames: ['screening_type', 'disposition'],
      registers: [this.registry],
    });
    this.riskScoreRecalculationsTotal = new Counter({
      name: 'risk_score_recalculations_total',
      help: 'Total risk score recalculations',
      labelNames: ['trigger_type'],
      registers: [this.registry],
    });
    this.dataErasureRequestsTotal = new Counter({
      name: 'data_erasure_requests_total',
      help: 'Total data erasure requests by status',
      labelNames: ['status'],
      registers: [this.registry],
    });
    this.activeVerificationRequests = new Gauge({
      name: 'active_verification_requests',
      help: 'Currently active verification requests',
      labelNames: ['tier', 'status'],
      registers: [this.registry],
    });
    this.webhookProcessingDurationSeconds = new Histogram({
      name: 'webhook_processing_duration_seconds',
      help: 'Webhook processing duration in seconds',
      labelNames: ['source', 'event_type'],
      registers: [this.registry],
    });
  }

  circuitBreakerStateToNumber(state: 'CLOSED' | 'HALF_OPEN' | 'OPEN'): number {
    return { CLOSED: 0, HALF_OPEN: 1, OPEN: 2 }[state];
  }
}
