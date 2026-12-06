// src/api/kyc/kyc.module.ts
import { Module } from '@nestjs/common';
import { KycController } from './kyc.controller';
import {
  InitiateKycUseCase,
  WorkflowConfigProvider,
} from '../../application/use-cases/initiate-kyc.use-case';
import { UploadKycDocumentUseCase } from '../../application/use-cases/upload-kyc-document.use-case';
import { GetKycStatusUseCase } from '../../application/use-cases/get-kyc-status.use-case';
import { GetKycHistoryUseCase } from '../../application/use-cases/get-kyc-history.use-case';
import { EscalateKycTierUseCase } from '../../application/use-cases/escalate-kyc-tier.use-case';
import { ConfigService } from '@nestjs/config';
import { AmlModule } from '../aml/aml.module';
import { AmlMatchRepositoryPort } from '../../application/use-cases/dispose-aml-alert.use-case';
import { VerificationRunner } from '../../application/workflow-engine/verification-runner';
import { ResumeVerificationUseCase } from '../../application/use-cases/resume-verification.use-case';
import { VerificationAutoRetryService } from './verification-auto-retry.service';
import { CustomerIdentityPort } from '../../application/ports/customer-identity.port';
import { RequestQueryPort } from '../../application/ports/request-query.port';
import { CUSTOMER_IDENTITY, REQUEST_QUERY } from '../../infrastructure/persistence/tokens';
import { RecordManualReviewUseCase } from '../../application/use-cases/record-manual-review.use-case';
import { NotificationPort } from '../../application/ports/notification.port';
import { DocumentStorageService } from '../../infrastructure/storage/document-storage.service';
import { TimerService } from '../../application/workflow-engine/timer.service';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { InMemoryObjectStore } from '../../infrastructure/storage/in-memory-object-store';
import {
  AML_MATCH_REPOSITORY,
  NOTIFICATION_PORT,
  TIMER_SERVICE,
  VENDOR_FACTORY,
  WORKFLOW_CONFIG_PROVIDER,
} from '../shared.tokens';
import {
  AUDIT_TRAIL_PORT,
  CUSTOMER_REPOSITORY,
  DOCUMENT_REPOSITORY,
  VERIFICATION_REQUEST_REPOSITORY,
  VERIFICATION_STEP_REPOSITORY,
} from '../../infrastructure/persistence/tokens';
import { CustomerRepositoryPort } from '../../application/ports/customer-repository.port';
import { VerificationRequestRepositoryPort } from '../../application/ports/verification-request-repository.port';
import { DocumentRepositoryPort } from '../../application/ports/document-repository.port';
import { AuditTrailPort } from '../../application/ports/audit-trail.port';
import { EncryptionService } from '../../infrastructure/encryption/encryption.service';
import { VerificationStepRepositoryPort } from '../../application/ports/verification-step-repository.port';
import { MetricsRegistry } from '../../infrastructure/monitoring/metrics.registry'; // IMPORT REGISTRY

/**
 * Wires KycController's four use cases. NotificationPort, TimerService's
 * repository, and the object store are still in-memory (InMemoryNotification,
 * InMemoryTimerRepository, InMemoryObjectStore) — Prisma-backed/S3-backed
 * versions of these three are explicitly flagged as Day 6+ hardening not
 * yet built (see Day 5's status notes). This means e2e tests exercise real
 * HTTP + real Postgres for everything EXCEPT notification delivery, timer
 * persistence across restarts, and document blob storage, which stay
 * process-local. Acceptable for demonstrating the wiring; a genuine
 * production deployment needs all three swapped before going live.
 */
@Module({
  imports: [AmlModule],
  controllers: [KycController],
  providers: [
    {
      provide: VerificationRunner,
      useFactory: (
        customerRepo: CustomerRepositoryPort,
        requestRepo: VerificationRequestRepositoryPort,
        auditTrail: AuditTrailPort,
        notifications: NotificationPort,
        vendorFactory: VendorAdapterFactory,
        timerService: TimerService,
        stepRepo: VerificationStepRepositoryPort,
        identityReader: CustomerIdentityPort,
        metrics: MetricsRegistry,
        amlRepo: AmlMatchRepositoryPort,
      ) =>
        new VerificationRunner(
          customerRepo,
          requestRepo,
          auditTrail,
          notifications,
          vendorFactory,
          timerService,
          stepRepo,
          identityReader,
          metrics,
          amlRepo,
        ),
      inject: [
        CUSTOMER_REPOSITORY,
        VERIFICATION_REQUEST_REPOSITORY,
        AUDIT_TRAIL_PORT,
        NOTIFICATION_PORT,
        VENDOR_FACTORY,
        TIMER_SERVICE,
        VERIFICATION_STEP_REPOSITORY,
        CUSTOMER_IDENTITY,
        MetricsRegistry,
        AML_MATCH_REPOSITORY,
      ],
    },
    {
      provide: 'InitiateKycUseCase',
      useFactory: (
        customerRepo: CustomerRepositoryPort,
        requestRepo: VerificationRequestRepositoryPort,
        auditTrail: AuditTrailPort,
        notifications: NotificationPort,
        configProvider: WorkflowConfigProvider,
        metrics: MetricsRegistry,
        identityReader: CustomerIdentityPort,
        runner: VerificationRunner,
      ) =>
        new InitiateKycUseCase(
          customerRepo,
          requestRepo,
          auditTrail,
          notifications,
          configProvider,
          undefined, // default India TierSelector
          metrics,
          identityReader,
          runner,
        ),
      inject: [
        CUSTOMER_REPOSITORY,
        VERIFICATION_REQUEST_REPOSITORY,
        AUDIT_TRAIL_PORT,
        NOTIFICATION_PORT,
        WORKFLOW_CONFIG_PROVIDER,
        MetricsRegistry,
        CUSTOMER_IDENTITY,
        VerificationRunner,
      ],
    },
    {
      provide: 'UploadKycDocumentUseCase',
      useFactory: (
        customerRepo: CustomerRepositoryPort,
        requestRepo: VerificationRequestRepositoryPort,
        documentRepo: DocumentRepositoryPort,
        encryptionService: EncryptionService,
        auditTrail: AuditTrailPort,
        configProvider: WorkflowConfigProvider,
        runner: VerificationRunner,
      ) => {
        const storage = new DocumentStorageService(
          encryptionService,
          new InMemoryObjectStore(),
          documentRepo,
          auditTrail,
        );
        return new UploadKycDocumentUseCase(
          customerRepo,
          requestRepo,
          documentRepo,
          storage,
          configProvider,
          runner,
        );
      },
      inject: [
        CUSTOMER_REPOSITORY,
        VERIFICATION_REQUEST_REPOSITORY,
        DOCUMENT_REPOSITORY,
        EncryptionService,
        AUDIT_TRAIL_PORT,
        WORKFLOW_CONFIG_PROVIDER,
        VerificationRunner,
      ],
    },
    {
      provide: ResumeVerificationUseCase,
      useFactory: (
        requestRepo: VerificationRequestRepositoryPort,
        customerRepo: CustomerRepositoryPort,
        configProvider: WorkflowConfigProvider,
        runner: VerificationRunner,
      ) => new ResumeVerificationUseCase(requestRepo, customerRepo, configProvider, runner),
      inject: [
        VERIFICATION_REQUEST_REPOSITORY,
        CUSTOMER_REPOSITORY,
        WORKFLOW_CONFIG_PROVIDER,
        VerificationRunner,
      ],
    },
    {
      provide: VerificationAutoRetryService,
      useFactory: (
        config: ConfigService,
        requests: RequestQueryPort,
        resume: ResumeVerificationUseCase,
      ) =>
        new VerificationAutoRetryService(
          Number(config.get('AUTO_RETRY_INTERVAL_SECONDS') ?? 0),
          requests,
          resume,
        ),
      inject: [ConfigService, REQUEST_QUERY, ResumeVerificationUseCase],
    },
    {
      provide: 'GetKycStatusUseCase',
      useFactory: (
        requestRepo: VerificationRequestRepositoryPort,
        workflowConfigProvider: WorkflowConfigProvider,
        documentRepo: DocumentRepositoryPort,
      ) => new GetKycStatusUseCase(requestRepo, workflowConfigProvider, documentRepo),
      inject: [VERIFICATION_REQUEST_REPOSITORY, WORKFLOW_CONFIG_PROVIDER, DOCUMENT_REPOSITORY],
    },
    {
      provide: 'GetKycHistoryUseCase',
      useFactory: (auditRepo: {
        findByCustomer: (customerId: string, filters?: object) => Promise<unknown[]>;
      }) => new GetKycHistoryUseCase(auditRepo),
      inject: [AUDIT_TRAIL_PORT],
    },
    {
      provide: 'EscalateKycTierUseCase',
      useFactory: (
        requestRepo: VerificationRequestRepositoryPort,
        customerRepo: CustomerRepositoryPort,
        auditTrail: AuditTrailPort,
      ) => new EscalateKycTierUseCase(requestRepo, customerRepo, auditTrail),
      inject: [VERIFICATION_REQUEST_REPOSITORY, CUSTOMER_REPOSITORY, AUDIT_TRAIL_PORT],
    },
    {
      provide: 'RecordManualReviewUseCase',
      useFactory: (
        requestRepo: VerificationRequestRepositoryPort,
        customerRepo: CustomerRepositoryPort,
        auditTrail: AuditTrailPort,
        notifications: NotificationPort,
      ) => new RecordManualReviewUseCase(requestRepo, customerRepo, auditTrail, notifications),
      inject: [
        VERIFICATION_REQUEST_REPOSITORY,
        CUSTOMER_REPOSITORY,
        AUDIT_TRAIL_PORT,
        NOTIFICATION_PORT,
      ],
    },
  ],
})
export class KycModule {}
