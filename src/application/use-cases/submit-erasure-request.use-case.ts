// src/application/use-cases/submit-erasure-request.use-case.ts
import { randomUUID } from 'crypto';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { DataErasureRepositoryPort } from '../ports/data-erasure-repository.port';
import { DataErasureCustomerNotFoundError } from './request-data-erasure.use-case';

export interface SubmitErasureRequestCommand {
  customerId: string;
  requestorId: string;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface SubmitErasureRequestResult {
  requestId: string;
  status: 'RECEIVED';
  customerResponse: string;
}

/**
 * What a data principal can do on their own: lodge the request. Whether it
 * can be honoured depends on legal holds (PMLA / the Nigerian AML Act, active
 * loans, investigations, litigation) that only the institution knows, so a
 * compliance officer evaluates and executes it. Letting the requester
 * declare their own holds would let anyone assert "no holds" and trigger an
 * irreversible anonymisation.
 */
export class SubmitErasureRequestUseCase {
  constructor(
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly erasureRepository: DataErasureRepositoryPort,
    private readonly auditTrail: AuditTrailPort,
  ) {}

  async execute(command: SubmitErasureRequestCommand): Promise<SubmitErasureRequestResult> {
    const customer = await this.customerRepository.findById(command.customerId);
    if (!customer) throw new DataErasureCustomerNotFoundError(command.customerId);

    const requestId = randomUUID();
    const requestDate = new Date();
    await this.erasureRepository.save({
      requestId,
      customerId: command.customerId,
      requestorId: command.requestorId,
      requestDate,
      status: 'RECEIVED',
      legalHolds: [],
      eligibleDataCategories: [],
      anonymisedDataCategories: null,
      scheduledCompletionDate: null,
      responseSentAt: null,
      completedAt: null,
    });
    await this.auditTrail.recordEvent({
      customerId: command.customerId,
      eventType: 'DataErasureRequested',
      actorType: command.actorType,
      actorId: command.actorId,
      correlationId: command.correlationId,
      eventPayload: { requestId, requestorId: command.requestorId },
    });

    return {
      requestId,
      status: 'RECEIVED',
      customerResponse:
        'We have received your erasure request. A compliance officer will check whether any legal ' +
        'retention obligation applies to your records, and you will be told what was erased, what ' +
        'must be kept and why. If you have questions, please contact our Grievance Officer.',
    };
  }
}
