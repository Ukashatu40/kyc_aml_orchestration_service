// src/application/use-cases/resume-verification.use-case.ts
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import {
  InvalidTransitionError,
  VerificationEvent,
} from '../../domain/state-machine/verification-state-machine';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { NotFoundError } from '../errors/not-found.error';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { VerificationRequestRepositoryPort } from '../ports/verification-request-repository.port';
import { VENDOR_RETRY_PENDING, VerificationRunner } from '../workflow-engine/verification-runner';
import { WorkflowConfigProvider } from './initiate-kyc.use-case';

export class ResumeRequestNotFoundError extends NotFoundError {
  constructor(requestId: string) {
    super(`No verification request found with ID ${requestId}`);
    this.name = 'ResumeRequestNotFoundError';
  }
}

export interface ResumeVerificationCommand {
  requestId: string;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface ResumeVerificationResult {
  requestId: string;
  status: VerificationStatus;
  retryPending: boolean;
}

/**
 * Re-runs verification for a request that is waiting on something we can
 * safely retry: one stalled on a vendor outage (retry-pending), or one whose
 * documents arrived but whose run never started (DOCUMENTS_RECEIVED, or an
 * INITIATED document-less tier). Any other state is a 409 — a verified,
 * rejected or under-review request must never be silently re-run.
 * Note: a retry re-executes the tier's whole workflow, including steps that
 * already succeeded.
 */
export class ResumeVerificationUseCase {
  constructor(
    private readonly requestRepository: VerificationRequestRepositoryPort,
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly workflowConfigProvider: WorkflowConfigProvider,
    private readonly runner: VerificationRunner,
  ) {}

  async execute(command: ResumeVerificationCommand): Promise<ResumeVerificationResult> {
    const request = await this.requestRepository.findById(command.requestId);
    if (!request) throw new ResumeRequestNotFoundError(command.requestId);
    const props = request.toProps();
    const customer = await this.customerRepository.findById(props.customerId);
    if (!customer) throw new ResumeRequestNotFoundError(command.requestId);

    const config = this.workflowConfigProvider.getConfig(props.tier);
    const machine = this.runner.buildMachine(props.status, props.customerId, command);

    const hasNoDocuments = config.requiredDocuments.length === 0;
    let startGuard;
    if (props.status === VerificationStatus.DOCUMENTS_RECEIVED) {
      startGuard = { allRequiredDocumentsPresent: true };
    } else if (props.status === VerificationStatus.INITIATED && hasNoDocuments) {
      startGuard = { workflowHasNoDocumentSteps: true };
    } else if (
      props.status === VerificationStatus.VERIFICATION_IN_PROGRESS &&
      props.currentStep === VENDOR_RETRY_PENDING
    ) {
      startGuard = undefined; // already in progress — run the steps again
    } else {
      throw new InvalidTransitionError(
        props.status,
        VerificationEvent.STEP_RETRY,
        machine.getAllowedEvents(),
        'this request is not waiting to be retried',
      );
    }

    const outcome = await this.runner.run({ request, customer, config, machine, startGuard });
    return { requestId: props.requestId, ...outcome };
  }
}
