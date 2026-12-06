// src/application/use-cases/record-manual-review.use-case.ts
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { DomainEventType } from '../../domain/events/domain-event-types';
import {
  VerificationEvent,
  VerificationStateMachine,
} from '../../domain/state-machine/verification-state-machine';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { NotFoundError } from '../errors/not-found.error';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { NotificationPort } from '../ports/notification.port';
import { VerificationRequestRepositoryPort } from '../ports/verification-request-repository.port';
import { JustificationTooShortError, MIN_JUSTIFICATION_LENGTH } from './dispose-aml-alert.use-case';

export type ManualReviewDecision = 'APPROVE' | 'REJECT';

export class ManualReviewRequestNotFoundError extends NotFoundError {
  constructor(requestId: string) {
    super(`No verification request found with ID ${requestId}`);
    this.name = 'ManualReviewRequestNotFoundError';
  }
}

export interface RecordManualReviewCommand {
  requestId: string;
  decision: ManualReviewDecision;
  justification: string;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface RecordManualReviewResult {
  requestId: string;
  status: VerificationStatus;
  decision: ManualReviewDecision;
}

/**
 * The compliance officer's decision on a request in ESCALATED_TO_MANUAL —
 * the mandatory final step of EDD and CBN Tier 3 ("the ESCALATED_TO_MANUAL
 * state is mandatory for EDD, not an exception path"). Until this existed
 * those requests could never leave that state. The decision drives the
 * state machine (so it is rejected with the allowed events if the request
 * is in any other state), and the justification is held to the same
 * 50-character minimum as an AML disposition, for the same reason: a
 * decision that cannot be explained cannot be defended to an inspector.
 */
export class RecordManualReviewUseCase {
  constructor(
    private readonly requestRepository: VerificationRequestRepositoryPort,
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly auditTrail: AuditTrailPort,
    private readonly notifications: NotificationPort,
  ) {}

  async execute(command: RecordManualReviewCommand): Promise<RecordManualReviewResult> {
    const justification = command.justification.trim();
    if (justification.length < MIN_JUSTIFICATION_LENGTH) {
      throw new JustificationTooShortError(justification.length);
    }

    const request = await this.requestRepository.findById(command.requestId);
    if (!request) throw new ManualReviewRequestNotFoundError(command.requestId);
    const { customerId } = request.toProps();
    const customer = await this.customerRepository.findById(customerId);
    if (!customer) throw new ManualReviewRequestNotFoundError(command.requestId);

    const approving = command.decision === 'APPROVE';
    const machine = new VerificationStateMachine(request.status, async (params) => {
      await this.auditTrail.recordEvent({
        customerId,
        eventType: DomainEventType.MANUAL_REVIEW_COMPLETED,
        actorType: command.actorType,
        actorId: command.actorId,
        correlationId: command.correlationId,
        eventPayload: {
          event: params.event,
          fromState: params.fromState,
          toState: params.toState,
          requestId: command.requestId,
          decision: command.decision,
          justification,
        },
      });
      await this.notifications.send({
        customerId,
        channel: 'IN_APP',
        templateId: `kyc-status-${params.toState.toLowerCase()}`,
        data: { requestId: command.requestId },
      });
    });

    const finalState = await machine.apply(
      approving ? VerificationEvent.MANUAL_APPROVED : VerificationEvent.MANUAL_REJECTED,
      { manualDecisionRecorded: true },
    );

    request.markCompleted(
      finalState === VerificationStatus.VERIFIED
        ? VerificationStatus.VERIFIED
        : VerificationStatus.REJECTED,
    );
    customer.transitionStatus(finalState);
    await this.requestRepository.save(request);
    await this.customerRepository.save(customer);

    return { requestId: command.requestId, status: finalState, decision: command.decision };
  }
}
