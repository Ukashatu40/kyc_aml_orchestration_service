// src/application/workflow-engine/verification-runner.ts
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { Customer } from '../../domain/entities/customer.entity';
import { VerificationRequest } from '../../domain/entities/verification-request.entity';
import {
  TransitionGuardContext,
  VerificationEvent,
  VerificationStateMachine,
} from '../../domain/state-machine/verification-state-machine';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { MetricsRegistry } from '../../infrastructure/monitoring/metrics.registry';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { CustomerIdentityPort } from '../ports/customer-identity.port';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { NotificationPort } from '../ports/notification.port';
import { TimerType } from '../ports/timer-repository.port';
import { VerificationRequestRepositoryPort } from '../ports/verification-request-repository.port';
import { VerificationStepRepositoryPort } from '../ports/verification-step-repository.port';
import { AmlMatchRepositoryPort } from '../use-cases/dispose-aml-alert.use-case';
import { mapStepResultsToRecords } from './step-result-mapper';
import { randomUUID } from 'crypto';
import { createStateMachineSideEffectHandler } from './state-machine-side-effects';
import { TimerService } from './timer.service';
import { VendorStepExecutor } from './vendor-step.executor';
import { WorkflowConfigYaml } from './workflow-config.schema';
import { WorkflowEngine } from './workflow-engine';

/** Marker stored in VerificationRequest.currentStep while a request waits for a vendor to recover. */
export const VENDOR_RETRY_PENDING = 'vendor-retry-pending';

export interface RunnerActor {
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface VerificationOutcome {
  status: VerificationStatus;
  /** True when the run ended on a transient vendor failure and the request is waiting to be retried, not rejected. */
  retryPending: boolean;
}

/**
 * Runs a tier's workflow for a request and maps the result onto the state
 * machine. One implementation shared by every entry point that starts or
 * resumes verification (document upload, initiating a document-less tier,
 * retrying after a vendor outage), so they cannot drift apart.
 *
 * The key distinction it enforces: a step that failed because a vendor was
 * unavailable is not a failed verification. It leaves the request in
 * VERIFICATION_IN_PROGRESS, marked retry-pending, so an outage can never be
 * mistaken for — or recorded as — a rejection of the customer.
 */
export class VerificationRunner {
  constructor(
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly requestRepository: VerificationRequestRepositoryPort,
    private readonly auditTrail: AuditTrailPort,
    private readonly notifications: NotificationPort,
    private readonly vendorFactory: VendorAdapterFactory,
    private readonly timerService: TimerService,
    private readonly stepRepository: VerificationStepRepositoryPort,
    private readonly identityReader: CustomerIdentityPort,
    private readonly metrics?: MetricsRegistry,
    private readonly amlMatchRepository?: AmlMatchRepositoryPort,
  ) {}

  buildMachine(
    status: VerificationStatus,
    customerId: string,
    actor: RunnerActor,
  ): VerificationStateMachine {
    return new VerificationStateMachine(
      status,
      createStateMachineSideEffectHandler(
        this.auditTrail,
        this.notifications,
        { customerId, ...actor },
        this.metrics,
      ),
    );
  }

  /**
   * @param startGuard when set, VERIFY_START is applied first (the request is
   * at DOCUMENTS_RECEIVED, or at INITIATED with no documents). Omit it when
   * resuming a request already in VERIFICATION_IN_PROGRESS.
   */
  async run(params: {
    request: VerificationRequest;
    customer: Customer;
    config: WorkflowConfigYaml;
    machine: VerificationStateMachine;
    startGuard?: TransitionGuardContext;
  }): Promise<VerificationOutcome> {
    const { request, customer, config, machine } = params;
    const { requestId, customerId } = request.toProps();

    // Read identity before any state change so unreadable identity data
    // fails the call cleanly instead of stranding a half-started request.
    const identity = await this.identityReader.read(customer);

    if (params.startGuard) {
      await machine.apply(VerificationEvent.VERIFY_START, params.startGuard);
    }

    const engine = new WorkflowEngine(new VendorStepExecutor(this.vendorFactory, this.metrics));
    const result = await engine.executeWorkflow(config, {
      customerId,
      requestId,
      flags: {},
      metadata: { tier: config.tier, ...identity },
    });
    await this.stepRepository.saveMany(
      mapStepResultsToRecords(requestId, config.steps, result.stepResults),
    );

    let retryPending = false;
    if (result.awaitingCallback) {
      await machine.apply(VerificationEvent.VENDOR_ASYNC, { isAsyncVendorStep: true });
      await this.timerService.scheduleFixedTimer({
        timerType: TimerType.VENDOR_CALLBACK_TIMEOUT,
        customerId,
        requestId,
      });
    } else if (
      result.allStepsSucceeded &&
      (await this.queueDispositionMatches(customerId, result))
    ) {
      // A screening that *completed* but found matches is not a clean pass:
      // a human must dispose of the matches before anyone is verified.
      await machine.apply(VerificationEvent.RISK_ELEVATED, { riskScoreExceedsEddThreshold: true });
    } else if (result.awaitingManualStep) {
      // Bridged onto risk.elevated: the workflow reached its mandatory officer-review step.
      await machine.apply(VerificationEvent.RISK_ELEVATED, { riskScoreExceedsEddThreshold: true });
    } else if (result.allStepsSucceeded) {
      await machine.apply(VerificationEvent.ALL_PASSED, { allStepsPassed: true });
    } else if (result.retryable) {
      await machine.apply(VerificationEvent.STEP_RETRY, { retriesRemaining: true });
      retryPending = true;
    } else {
      await machine.apply(VerificationEvent.STEP_FAILED, { stepFailureNonRecoverable: true });
    }

    const status = machine.getCurrentState();
    await this.persist(request, customer, status, retryPending);
    return { status, retryPending };
  }

  /** Records matches from any step whose vendor result asks for disposition; true if there were any. */
  private async queueDispositionMatches(
    customerId: string,
    result: Awaited<ReturnType<WorkflowEngine['executeWorkflow']>>,
  ): Promise<boolean> {
    let found = false;
    for (const step of result.stepResults) {
      const data = step.vendorResult?.normalisedData;
      if (data?.requiresDisposition !== true) continue;
      found = true;
      const matches = Array.isArray(data.matches)
        ? (data.matches as Array<{
            matchedName: string;
            matchedList: string;
            matchConfidence: number;
            riskScore: number;
            matchedAttributes: Record<string, unknown>;
          }>)
        : [];
      for (const match of matches) {
        await this.amlMatchRepository?.recordMatch({
          matchId: randomUUID(),
          customerId,
          screeningKey: step.vendorResult?.vendorReferenceId ?? randomUUID(),
          matchedName: match.matchedName,
          matchedList: match.matchedList,
          matchConfidence: match.matchConfidence,
          riskScore: match.riskScore,
          matchedAttributes: match.matchedAttributes,
          disposition: 'PENDING',
        });
      }
    }
    return found;
  }

  async persist(
    request: VerificationRequest,
    customer: Customer,
    status: VerificationStatus,
    retryPending = false,
  ): Promise<void> {
    const props = request.toProps();
    const isTerminal =
      status === VerificationStatus.VERIFIED || status === VerificationStatus.REJECTED;
    await this.requestRepository.save(
      VerificationRequest.reconstitute({
        ...props,
        status,
        currentStep: retryPending ? VENDOR_RETRY_PENDING : props.currentStep,
        completedAt: isTerminal ? new Date() : props.completedAt,
      }),
    );
    customer.transitionStatus(status);
    await this.customerRepository.save(customer);
  }
}
