// src/application/use-cases/initiate-kyc.use-case.ts
import { randomUUID } from 'crypto';
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { isTierUpgrade } from '../../domain/value-objects/tier-order';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { VerificationRequest } from '../../domain/entities/verification-request.entity';
import { TierSelector } from '../../domain/strategies/tier-selector';
import {
  VerificationEvent,
  VerificationStateMachine,
} from '../../domain/state-machine/verification-state-machine';
import { WorkflowConfigYaml } from '../workflow-engine/workflow-config.schema';
import { createStateMachineSideEffectHandler } from '../workflow-engine/state-machine-side-effects';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { VerificationRequestRepositoryPort } from '../ports/verification-request-repository.port';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { NotificationPort } from '../ports/notification.port';
import { NotFoundError } from '../../application/errors/not-found.error';
import { MetricsRegistry } from '../../infrastructure/monitoring/metrics.registry';
import { Customer } from '../../domain/entities/customer.entity';
import { Jurisdiction } from '../../domain/value-objects/jurisdiction.enum';
import { CbnTierSelector } from '../../domain/strategies/cbn-tier-selector';
import { CustomerIdentityPort } from '../ports/customer-identity.port';
import { VerificationRunner } from '../workflow-engine/verification-runner';
import { ValidationError } from '../errors/validation.error';

export class CustomerNotFoundError extends NotFoundError {
  constructor(customerId: string) {
    super(`No customer found with ID ${customerId}`);
    this.name = 'CustomerNotFoundError';
  }
}

export interface InitiateKycCommand {
  customerId: string;
  loanAmountInr: number;
  isPep: boolean;
  isHighRiskJurisdiction: boolean;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface InitiateKycResult {
  requestId: string;
  tier: KycTier;
  status: VerificationStatus;
}

/** Provides the loaded WorkflowConfigYaml for a tier — injected so tests don't touch the filesystem; production wiring (shared-infrastructure.module.ts) delegates to each tier's VerificationStrategy.getWorkflowConfig(), which loads and caches config/workflows/*.yml. */
export interface WorkflowConfigProvider {
  getConfig(tier: KycTier): WorkflowConfigYaml;
}

/**
 * Determines the customer's KYC tier, creates a VerificationRequest,
 * drives it through NOT_STARTED -> INITIATED -> DOCUMENTS_PENDING via the
 * state machine, and persists both the request and the customer's mirrored
 * status. Deliberately stops at DOCUMENTS_PENDING — the customer must
 * still upload documents (a separate API call/use case) before
 * VERIFY_START can fire and the actual vendor workflow begins.
 */
export class InitiateKycUseCase {
  constructor(
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly requestRepository: VerificationRequestRepositoryPort,
    private readonly auditTrail: AuditTrailPort,
    private readonly notifications: NotificationPort,
    private readonly workflowConfigProvider: WorkflowConfigProvider,
    private readonly tierSelector: TierSelector = new TierSelector(),
    private readonly metrics?: MetricsRegistry,
    private readonly identityReader?: CustomerIdentityPort,
    private readonly runner?: VerificationRunner,
    private readonly cbnTierSelector: CbnTierSelector = new CbnTierSelector(),
  ) {}

  async execute(command: InitiateKycCommand): Promise<InitiateKycResult> {
    const customer = await this.customerRepository.findById(command.customerId);
    if (!customer) {
      throw new CustomerNotFoundError(command.customerId);
    }

    const tier = await this.selectTier(customer, command);
    const config = this.workflowConfigProvider.getConfig(tier);

    this.metrics?.kycInitiationTotal.inc({ tier, product_type: 'unspecified' });

    const requestId = randomUUID();
    const expiresAt = new Date(Date.now() + config.targetCompletionMinutes * 60 * 1000);
    const request = VerificationRequest.create({
      requestId,
      customerId: command.customerId,
      tier,
      workflowConfigVersion: '1.0.0',
      initiatedBy: command.actorId,
      expiresAt,
      retryOf: null,
    });

    const sideEffectHandler = createStateMachineSideEffectHandler(
      this.auditTrail,
      this.notifications,
      {
        customerId: command.customerId,
        actorId: command.actorId,
        actorType: command.actorType,
        correlationId: command.correlationId,
      },
      this.metrics,
    );
    const stateMachine = new VerificationStateMachine(
      VerificationStatus.NOT_STARTED,
      sideEffectHandler,
    );

    await stateMachine.apply(VerificationEvent.KYC_INITIATED, {
      validCustomerAndTierAssigned: true,
    });

    const hasDocumentSteps = config.requiredDocuments.length > 0;
    if (!hasDocumentSteps) {
      return this.verifyWithoutDocuments(request, customer, tier, config, stateMachine, command);
    }
    await stateMachine.apply(VerificationEvent.DOCS_REQUESTED, {
      workflowHasDocumentSteps: hasDocumentSteps,
    });

    const finalStatus = stateMachine.getCurrentState();

    // VerificationRequest (Day 1) doesn't expose a public status setter
    // beyond markCompleted — reconstitute with the state machine's result
    // rather than adding a setter that would let anything else bypass the
    // state machine, which is exactly the anti-pattern the spec warns
    // against (p.37-38, "String-Based State Management").
    const persistedRequest = VerificationRequest.reconstitute({
      ...request.toProps(),
      status: finalStatus,
      currentStep: 'awaiting-documents',
    });
    await this.requestRepository.save(persistedRequest);

    if (isTierUpgrade(customer.kycTier, tier, customer.jurisdiction)) {
      customer.upgradeTier(tier);
    }
    customer.transitionStatus(finalStatus);
    await this.customerRepository.save(customer);

    return { requestId, tier, status: finalStatus };
  }

  /**
   * India: loan amount / PEP / jurisdiction risk (TierSelector). Nigeria: CBN
   * Tiered KYC, driven by which identity numbers are on file — BVN or NIN
   * gives Tier 1, both give Tier 2, a PEP is always Tier 3. Address-driven
   * Tier 3 is reached by escalation once an address has been verified, so
   * `addressVerified` is false at initiation.
   */
  private async selectTier(customer: Customer, command: InitiateKycCommand): Promise<KycTier> {
    if (customer.jurisdiction !== Jurisdiction.NIGERIA) {
      return this.tierSelector.selectTier({
        loanAmountInr: command.loanAmountInr,
        isPep: command.isPep,
        isHighRiskJurisdiction: command.isHighRiskJurisdiction,
      });
    }
    if (!this.identityReader) {
      throw new ValidationError('Nigerian onboarding requires an identity reader to be configured');
    }
    const identity = await this.identityReader.read(customer);
    try {
      return this.cbnTierSelector.selectTier({
        bvnVerified: Boolean(identity.bvn),
        ninVerified: Boolean(identity.nin),
        addressVerified: false,
        isPep: command.isPep,
      });
    } catch {
      throw new ValidationError('A Nigerian customer needs a BVN or NIN on file to be onboarded');
    }
  }

  /** Tiers with no required documents (CBN Tier 1/2) have nothing to wait for: verification starts now. */
  private async verifyWithoutDocuments(
    request: VerificationRequest,
    customer: Customer,
    tier: KycTier,
    config: WorkflowConfigYaml,
    stateMachine: VerificationStateMachine,
    command: InitiateKycCommand,
  ): Promise<InitiateKycResult> {
    if (!this.runner) {
      throw new ValidationError('This tier verifies immediately and needs a verification runner');
    }
    if (isTierUpgrade(customer.kycTier, tier, customer.jurisdiction)) {
      customer.upgradeTier(tier);
    }
    // Persist INITIATED first so a failure during verification leaves a
    // resumable request on record rather than audit events for nothing.
    await this.runner.persist(request, customer, stateMachine.getCurrentState());
    const outcome = await this.runner.run({
      request,
      customer,
      config,
      machine: stateMachine,
      startGuard: { workflowHasNoDocumentSteps: true },
    });
    void command;
    return { requestId: request.requestId, tier, status: outcome.status };
  }
}
