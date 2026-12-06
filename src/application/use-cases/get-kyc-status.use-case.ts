// src/application/use-cases/get-kyc-status.use-case.ts
import { NotFoundError } from '../../application/errors/not-found.error';
import { VerificationRequestRepositoryPort } from '../ports/verification-request-repository.port';
import { DocumentRepositoryPort } from '../ports/document-repository.port';
import { describeRequestPhase } from './request-phase';
import { WorkflowConfigProvider } from './initiate-kyc.use-case';

export class KycStatusNotFoundError extends NotFoundError {
  constructor(requestId: string) {
    super(`No verification request found with ID ${requestId}`);
    this.name = 'KycStatusNotFoundError';
  }
}

export class GetKycStatusUseCase {
  constructor(
    private readonly requestRepository: VerificationRequestRepositoryPort,
    private readonly workflowConfigProvider?: WorkflowConfigProvider,
    private readonly documentRepository?: DocumentRepositoryPort,
  ) {}

  /** `scopeToCustomerId` confines a customer-role caller to their own request; a request owned by someone else reads as not found, not forbidden, so its existence isn't confirmed. */
  async execute(requestId: string, scopeToCustomerId?: string) {
    const request = await this.requestRepository.findById(requestId);
    if (!request) throw new KycStatusNotFoundError(requestId);
    const props = request.toProps();
    if (scopeToCustomerId && props.customerId !== scopeToCustomerId) {
      throw new KycStatusNotFoundError(requestId);
    }
    const requiredDocuments = this.workflowConfigProvider
      ? this.workflowConfigProvider.getConfig(props.tier).requiredDocuments
      : [];
    const received = this.documentRepository
      ? await this.documentRepository.findActiveByCustomer(props.customerId)
      : [];
    return {
      requestId: props.requestId,
      customerId: props.customerId,
      tier: props.tier,
      status: props.status,
      ...describeRequestPhase(props.status, props.currentStep),
      currentStep: props.currentStep,
      createdAt: props.createdAt,
      completedAt: props.completedAt,
      expiresAt: props.expiresAt,
      requiredDocuments: requiredDocuments.map((d) => ({
        documentType: d.documentType,
        mandatory: d.mandatory,
      })),
      receivedDocuments: [...new Set(received.map((d) => d.documentType))],
    };
  }
}
