// src/domain/events/domain-event-types.ts
/**
 * The canonical domain event type names per Section A3.5. Previously,
 * state-machine-side-effects.ts emitted generic "StateTransition:X->Y"
 * strings instead of these discrete named events — a real gap between the
 * spec's explicit event list and what the audit trail actually recorded.
 * This map resolves every VerificationEvent to its correct spec-named
 * counterpart, so RBI inspection reports and audit queries show
 * "KycApproved" rather than "StateTransition:VERIFICATION_IN_PROGRESS->VERIFIED".
 */
export enum DomainEventType {
  KYC_INITIATED = 'KycInitiated',
  DOCUMENT_UPLOADED = 'DocumentUploaded',
  DOCUMENT_VALIDATION_FAILED = 'DocumentValidationFailed',
  VENDOR_VERIFICATION_REQUESTED = 'VendorVerificationRequested',
  VENDOR_RESPONSE_RECEIVED = 'VendorResponseReceived',
  VENDOR_TIMEOUT_OCCURRED = 'VendorTimeoutOccurred',
  RISK_SCORE_CALCULATED = 'RiskScoreCalculated',
  RISK_TIER_UPGRADED = 'RiskTierUpgraded',
  KYC_APPROVED = 'KycApproved',
  KYC_REJECTED = 'KycRejected',
  EDD_ESCALATED = 'EddEscalated',
  MANUAL_REVIEW_COMPLETED = 'ManualReviewCompleted',
  RE_VERIFICATION_TRIGGERED = 'ReVerificationTriggered',
  ACCOUNT_SUSPENDED = 'AccountSuspended',
  ACCOUNT_REINSTATED = 'AccountReinstated',
  DATA_ERASURE_REQUESTED = 'DataErasureRequested',
  DATA_ERASURE_EXECUTED = 'DataErasureExecuted',
  AUDIT_TRAIL_EXPORTED = 'AuditTrailExported',
  // Additional events beyond the spec's list, needed for completeness of
  // this project's actual domain (the spec's list wasn't exhaustive for
  // every state this system models):
  DOCUMENT_DECRYPTED = 'DocumentDecrypted',
  DOCUMENT_METADATA_VIEWED = 'DocumentMetadataViewed',
  DOCUMENT_DEACTIVATED = 'DocumentDeactivated',
  AML_ALERT_CLEARED = 'AmlAlertCleared',
  AML_ALERT_ESCALATED = 'AmlAlertEscalated',
  MANUAL_TIER_ESCALATION = 'ManualTierEscalation',
  STATE_TRANSITION_GENERIC = 'StateTransitionGeneric', // fallback for transitions with no more specific named event
  AML_ALERT_UNDER_REVIEW = 'AmlAlertUnderReview',
  STR_PREPARATION_TASK_CREATED = 'StrPreparationTaskCreated',
}

import { VerificationEvent } from '../state-machine/verification-state-machine';
import { VerificationStatus } from '../value-objects/verification-status.enum';

/**
 * Resolves a (event, toState) pair to the correct spec-named
 * DomainEventType. Falls back to STATE_TRANSITION_GENERIC only for
 * transitions the spec's event list genuinely has no discrete name for
 * (e.g. the intermediate step.passed/step.retry loop within
 * VERIFICATION_IN_PROGRESS).
 */
export function resolveDomainEventType(
  event: VerificationEvent,
  toState: VerificationStatus,
): DomainEventType {
  // toState is part of this function's documented (event, toState) contract
  // — kept in the signature for future transitions that need it to
  // disambiguate (see the TIMER_72H case below), even though no current
  // branch reads it yet.
  void toState;
  switch (true) {
    case event === VerificationEvent.KYC_INITIATED:
      return DomainEventType.KYC_INITIATED;
    case event === VerificationEvent.ALL_PASSED:
      return DomainEventType.KYC_APPROVED;
    case event === VerificationEvent.STEP_FAILED:
      return DomainEventType.KYC_REJECTED;
    case event === VerificationEvent.MANUAL_APPROVED:
    case event === VerificationEvent.MANUAL_REJECTED:
      return DomainEventType.MANUAL_REVIEW_COMPLETED;
    case event === VerificationEvent.RISK_ELEVATED:
      return DomainEventType.EDD_ESCALATED;
    case event === VerificationEvent.TIMER_72H:
      return DomainEventType.EDD_ESCALATED; // also lands on ESCALATED_TO_MANUAL, same event semantics
    case event === VerificationEvent.RISK_CHANGED:
    case event === VerificationEvent.REG_UPDATE:
      return DomainEventType.RE_VERIFICATION_TRIGGERED;
    case event === VerificationEvent.COMPLIANCE_FREEZE:
      return DomainEventType.ACCOUNT_SUSPENDED;
    case event === VerificationEvent.COMPLIANCE_LIFT:
      return DomainEventType.ACCOUNT_REINSTATED;
    case event === VerificationEvent.DOC_UPLOADED:
      return DomainEventType.DOCUMENT_UPLOADED;
    case event === VerificationEvent.TIMER_48H:
      return DomainEventType.DOCUMENT_VALIDATION_FAILED;
    case event === VerificationEvent.VENDOR_ASYNC:
      return DomainEventType.VENDOR_VERIFICATION_REQUESTED;
    case event === VerificationEvent.CALLBACK_RECEIVED:
      return DomainEventType.VENDOR_RESPONSE_RECEIVED;
    default:
      return DomainEventType.STATE_TRANSITION_GENERIC;
  }
}
