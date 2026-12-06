// src/application/use-cases/request-phase.ts
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { VENDOR_RETRY_PENDING } from '../workflow-engine/verification-runner';

export type RequestPhase =
  | 'STARTING'
  | 'AWAITING_DOCUMENTS'
  | 'VERIFYING'
  | 'WAITING_ON_VENDOR'
  | 'AWAITING_VENDOR_RESPONSE'
  | 'UNDER_REVIEW'
  | 'VERIFIED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'RE_VERIFICATION_REQUIRED'
  | 'SUSPENDED';

export interface RequestPhaseInfo {
  phase: RequestPhase;
  /** Safe to show to the customer as-is. Never names a vendor, an internal error, or a rejection reason. */
  customerMessage: string;
}

/**
 * The one place that turns internal state into customer-facing wording, so
 * every client says the same true thing. In particular a vendor outage
 * (WAITING_ON_VENDOR) reads as "taking longer", never as a failed verification.
 * The wording claims only what the system actually does.
 */
export function describeRequestPhase(
  status: VerificationStatus,
  currentStep: string | null,
): RequestPhaseInfo {
  switch (status) {
    case VerificationStatus.NOT_STARTED:
    case VerificationStatus.INITIATED:
      return { phase: 'STARTING', customerMessage: 'Your verification is being set up.' };
    case VerificationStatus.DOCUMENTS_PENDING:
      return {
        phase: 'AWAITING_DOCUMENTS',
        customerMessage: 'Please upload the required documents to continue.',
      };
    case VerificationStatus.DOCUMENTS_RECEIVED:
      return { phase: 'VERIFYING', customerMessage: 'We are verifying your details.' };
    case VerificationStatus.VERIFICATION_IN_PROGRESS:
      return currentStep === VENDOR_RETRY_PENDING
        ? {
            phase: 'WAITING_ON_VENDOR',
            customerMessage:
              'Verification is taking longer than usual because a verification service is temporarily unavailable. Your details have not been rejected.',
          }
        : { phase: 'VERIFYING', customerMessage: 'We are verifying your details.' };
    case VerificationStatus.VENDOR_CALLBACK_AWAITED:
      return {
        phase: 'AWAITING_VENDOR_RESPONSE',
        customerMessage: 'We are waiting for the result of your video verification.',
      };
    case VerificationStatus.ESCALATED_TO_MANUAL:
      return {
        phase: 'UNDER_REVIEW',
        customerMessage: 'A compliance officer is reviewing your application.',
      };
    case VerificationStatus.VERIFIED:
      return { phase: 'VERIFIED', customerMessage: 'Your identity has been verified.' };
    case VerificationStatus.REJECTED:
      return {
        phase: 'REJECTED',
        customerMessage: 'We could not verify your identity. Please contact support.',
      };
    case VerificationStatus.EXPIRED:
      return {
        phase: 'EXPIRED',
        customerMessage: 'This verification expired before it was completed. Please start again.',
      };
    case VerificationStatus.RE_VERIFICATION_REQUIRED:
      return {
        phase: 'RE_VERIFICATION_REQUIRED',
        customerMessage: 'We need to verify your identity again.',
      };
    case VerificationStatus.SUSPENDED:
      return {
        phase: 'SUSPENDED',
        customerMessage: 'Your account is on hold. Please contact support.',
      };
  }
}
