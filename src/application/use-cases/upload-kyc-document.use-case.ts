// src/application/use-cases/upload-kyc-document.use-case.ts
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { DocumentType } from '../../domain/value-objects/document-type.enum';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { VerificationEvent } from '../../domain/state-machine/verification-state-machine';
import { VerificationRunner } from '../workflow-engine/verification-runner';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { VerificationRequestRepositoryPort } from '../ports/verification-request-repository.port';
import { DocumentRepositoryPort } from '../ports/document-repository.port';
import { DocumentStorageService } from '../../infrastructure/storage/document-storage.service';
import { WorkflowConfigProvider } from './initiate-kyc.use-case';
import { NotFoundError } from '../../application/errors/not-found.error';
import { ValidationError } from '../../application/errors/validation.error';

export class VerificationRequestNotFoundError extends NotFoundError {
  constructor(requestId: string) {
    super(`No verification request found with ID ${requestId}`);
    this.name = 'VerificationRequestNotFoundError';
  }
}

export class UploadDocumentCustomerNotFoundError extends NotFoundError {
  constructor(customerId: string) {
    super(`No customer found with ID ${customerId}`);
    this.name = 'UploadDocumentCustomerNotFoundError';
  }
}

export interface UploadKycDocumentCommand {
  requestId: string;
  customerId: string;
  documentType: DocumentType;
  fileBytes: Buffer;
  /** Set for customer-role callers: the only customer whose requests they may touch. */
  scopeToCustomerId?: string;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface UploadKycDocumentResult {
  documentId: string;
  requestStatus: VerificationStatus;
  allRequiredDocumentsPresent: boolean;
}

export class UploadKycDocumentUseCase {
  constructor(
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly requestRepository: VerificationRequestRepositoryPort,
    private readonly documentRepository: DocumentRepositoryPort,
    private readonly documentStorageService: DocumentStorageService,
    private readonly workflowConfigProvider: WorkflowConfigProvider,
    private readonly runner: VerificationRunner,
  ) {}

  async execute(command: UploadKycDocumentCommand): Promise<UploadKycDocumentResult> {
    const request = await this.requestRepository.findById(command.requestId);
    if (!request) throw new VerificationRequestNotFoundError(command.requestId);
    const ownerId = request.toProps().customerId;
    if (command.scopeToCustomerId && ownerId !== command.scopeToCustomerId) {
      throw new VerificationRequestNotFoundError(command.requestId);
    }
    if (command.customerId !== ownerId) {
      throw new ValidationError('customerId does not match the verification request');
    }

    const customer = await this.customerRepository.findById(command.customerId);
    if (!customer) throw new UploadDocumentCustomerNotFoundError(command.customerId);

    const actor = {
      actorType: command.actorType,
      actorId: command.actorId,
      correlationId: command.correlationId,
    };
    const machine = this.runner.buildMachine(request.status, command.customerId, actor);
    // Refuse before storing anything: a document must not be accepted into a
    // request that is not collecting documents.
    if (!machine.getAllowedEvents().includes(VerificationEvent.DOC_UPLOADED)) {
      await machine.apply(VerificationEvent.DOC_UPLOADED, { documentValidNotExpired: true });
    }

    const document = await this.documentStorageService.uploadDocument(
      command.customerId,
      command.documentType,
      command.fileBytes,
      actor,
    );

    const config = this.workflowConfigProvider.getConfig(request.toProps().tier);
    const activeDocuments = await this.documentRepository.findActiveByCustomer(command.customerId);
    const uploadedTypes = new Set(activeDocuments.map((d) => d.documentType));
    const allRequiredDocumentsPresent = config.requiredDocuments
      .filter((d) => d.mandatory)
      .every((d) => uploadedTypes.has(d.documentType));

    // The request stays in DOCUMENTS_PENDING until the last required document
    // arrives; only then does it move on and verification begin.
    if (!allRequiredDocumentsPresent) {
      return {
        documentId: document.documentId,
        requestStatus: request.status,
        allRequiredDocumentsPresent,
      };
    }

    await machine.apply(VerificationEvent.DOC_UPLOADED, { documentValidNotExpired: true });
    const outcome = await this.runner.run({
      request,
      customer,
      config,
      machine,
      startGuard: { allRequiredDocumentsPresent: true },
    });

    return {
      documentId: document.documentId,
      requestStatus: outcome.status,
      allRequiredDocumentsPresent,
    };
  }
}
