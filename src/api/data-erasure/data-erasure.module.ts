// src/api/data-erasure/data-erasure.module.ts
import { Module } from '@nestjs/common';
import { DataErasureController } from './data-erasure.controller';
import { SubmitErasureRequestUseCase } from '../../application/use-cases/submit-erasure-request.use-case';
import { RequestDataErasureUseCase } from '../../application/use-cases/request-data-erasure.use-case';
import { PrismaDataErasureRepository } from '../../infrastructure/persistence/prisma-data-erasure.repository';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { AUDIT_TRAIL_PORT, CUSTOMER_REPOSITORY } from '../../infrastructure/persistence/tokens';
import { DATA_ERASURE_REPOSITORY, TIMER_SERVICE } from '../shared.tokens';
import { CustomerRepositoryPort } from '../../application/ports/customer-repository.port';
import { AuditTrailPort } from '../../application/ports/audit-trail.port';
import { TimerService } from '../../application/workflow-engine/timer.service';
import { DataErasureRepositoryPort } from '../../application/ports/data-erasure-repository.port';

@Module({
  controllers: [DataErasureController],
  providers: [
    {
      provide: DATA_ERASURE_REPOSITORY,
      useFactory: (prisma: PrismaService) => new PrismaDataErasureRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: 'SubmitErasureRequestUseCase',
      useFactory: (
        customerRepo: CustomerRepositoryPort,
        erasureRepo: DataErasureRepositoryPort,
        auditTrail: AuditTrailPort,
      ) => new SubmitErasureRequestUseCase(customerRepo, erasureRepo, auditTrail),
      inject: [CUSTOMER_REPOSITORY, DATA_ERASURE_REPOSITORY, AUDIT_TRAIL_PORT],
    },
    {
      provide: 'RequestDataErasureUseCase',
      useFactory: (
        customerRepo: CustomerRepositoryPort,
        erasureRepo: DataErasureRepositoryPort,
        auditTrail: AuditTrailPort,
        timerService: TimerService,
      ) => new RequestDataErasureUseCase(customerRepo, erasureRepo, auditTrail, timerService),
      inject: [CUSTOMER_REPOSITORY, DATA_ERASURE_REPOSITORY, AUDIT_TRAIL_PORT, TIMER_SERVICE],
    },
  ],
})
export class DataErasureModule {}
