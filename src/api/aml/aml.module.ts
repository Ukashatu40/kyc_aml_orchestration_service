// src/api/aml/aml.module.ts
import { Module } from '@nestjs/common';
import { AmlController } from './aml.controller';
import { DisposeAmlAlertUseCase } from '../../application/use-cases/dispose-aml-alert.use-case';
import { TriggerAmlScreeningUseCase } from '../../application/use-cases/trigger-aml-screening.use-case';
import { GetAmlScreeningResultUseCase } from '../../application/use-cases/get-aml-screening-result.use-case';
import { RegisterOngoingMonitoringUseCase } from '../../application/use-cases/register-ongoing-monitoring.use-case';
import { AUDIT_TRAIL_PORT, CUSTOMER_REPOSITORY } from '../../infrastructure/persistence/tokens';
import {
  AML_MATCH_REPOSITORY,
  VENDOR_FACTORY,
  STR_PREPARATION_TASK_REPOSITORY,
  NOTIFICATION_PORT,
} from '../shared.tokens';
import { AuditTrailPort } from '../../application/ports/audit-trail.port';
import { AmlMatchRepositoryPort } from '../../application/use-cases/dispose-aml-alert.use-case';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { InMemoryStrPreparationTaskRepository } from '../../infrastructure/persistence/in-memory-str-preparation-task-repository';
import { ClassifyAmlBatchUseCase } from '../../application/use-cases/classify-aml-batch.use-case';
import { NotificationPort } from '../../application/ports/notification.port';
import { CustomerRepositoryPort } from '../../application/ports/customer-repository.port';

class InMemoryAmlMatchRepository implements AmlMatchRepositoryPort {
  private matches = new Map<
    string,
    { matchId: string; customerId: string; matchedName: string; matchConfidence: number }
  >();
  async findMatchById(matchId: string) {
    return this.matches.get(matchId) ?? null;
  }
  async saveDisposition(): Promise<void> {}
  seed(m: { matchId: string; customerId: string; matchedName: string; matchConfidence: number }) {
    this.matches.set(m.matchId, m);
  }
}

@Module({
  controllers: [AmlController],
  providers: [
    { provide: AML_MATCH_REPOSITORY, useClass: InMemoryAmlMatchRepository },
    {
      provide: 'DisposeAmlAlertUseCase',
      useFactory: (amlRepo: AmlMatchRepositoryPort, auditTrail: AuditTrailPort) =>
        new DisposeAmlAlertUseCase(amlRepo, auditTrail),
      inject: [AML_MATCH_REPOSITORY, AUDIT_TRAIL_PORT],
    },
    {
      provide: 'TriggerAmlScreeningUseCase',
      useFactory: (vendorFactory: VendorAdapterFactory, auditTrail: AuditTrailPort) =>
        new TriggerAmlScreeningUseCase(vendorFactory, auditTrail),
      inject: [VENDOR_FACTORY, AUDIT_TRAIL_PORT],
    },
    {
      provide: 'GetAmlScreeningResultUseCase',
      useFactory: (vendorFactory: VendorAdapterFactory) =>
        new GetAmlScreeningResultUseCase(vendorFactory),
      inject: [VENDOR_FACTORY],
    },
    {
      provide: 'RegisterOngoingMonitoringUseCase',
      useFactory: (vendorFactory: VendorAdapterFactory, auditTrail: AuditTrailPort) =>
        new RegisterOngoingMonitoringUseCase(vendorFactory, auditTrail),
      inject: [VENDOR_FACTORY, AUDIT_TRAIL_PORT],
    },
    { provide: STR_PREPARATION_TASK_REPOSITORY, useClass: InMemoryStrPreparationTaskRepository },
    {
      provide: 'ClassifyAmlBatchUseCase',
      useFactory: (
        customerRepo: CustomerRepositoryPort,
        amlRepo: AmlMatchRepositoryPort,
        auditTrail: AuditTrailPort,
        notifications: NotificationPort,
        strTaskPort: any,
      ) =>
        new ClassifyAmlBatchUseCase(customerRepo, amlRepo, auditTrail, notifications, strTaskPort),
      inject: [
        CUSTOMER_REPOSITORY,
        AML_MATCH_REPOSITORY,
        AUDIT_TRAIL_PORT,
        NOTIFICATION_PORT,
        STR_PREPARATION_TASK_REPOSITORY,
      ],
    },
  ],
  exports: [AML_MATCH_REPOSITORY],
})
export class AmlModule {}
