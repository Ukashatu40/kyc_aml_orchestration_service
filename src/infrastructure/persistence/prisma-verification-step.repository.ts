// src/infrastructure/persistence/prisma-verification-step.repository.ts
import {
  VerificationStepRecord,
  VerificationStepRepositoryPort,
} from '../../application/ports/verification-step-repository.port';
import { PrismaService } from './prisma.service';
import type {
  VendorType as PrismaVendorType,
  StepStatus as PrismaStepStatus,
} from '@prisma/client';
import type { VerificationStep as PrismaStepRow } from '@prisma/client';

export class PrismaVerificationStepRepository implements VerificationStepRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async saveMany(steps: VerificationStepRecord[]): Promise<void> {
    if (steps.length === 0) return;
    await this.prisma.verificationStep.createMany({
      data: steps.map((s) => ({
        stepId: s.stepId,
        requestId: s.requestId,
        vendorType: s.vendorType as PrismaVendorType | null,
        vendorAdapterVersion: s.vendorAdapterVersion,
        stepOrder: s.stepOrder,
        status: s.status as PrismaStepStatus,
        vendorReferenceId: s.vendorReferenceId,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        retryCount: s.retryCount,
        errorCode: s.errorCode,
      })),
    });
  }

  async findByRequestId(requestId: string): Promise<VerificationStepRecord[]> {
    const rows = await this.prisma.verificationStep.findMany({
      where: { requestId },
      orderBy: { stepOrder: 'asc' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  private toDomain(row: PrismaStepRow): VerificationStepRecord {
    return {
      stepId: row.stepId,
      requestId: row.requestId,
      vendorType: row.vendorType,
      vendorAdapterVersion: row.vendorAdapterVersion,
      stepOrder: row.stepOrder,
      status: row.status as VerificationStepRecord['status'],
      vendorReferenceId: row.vendorReferenceId,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      retryCount: row.retryCount,
      errorCode: row.errorCode,
    };
  }
}
