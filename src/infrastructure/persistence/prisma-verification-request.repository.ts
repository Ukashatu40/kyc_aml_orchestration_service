// src/infrastructure/persistence/prisma-verification-request.repository.ts
import { VerificationRequest } from '../../domain/entities/verification-request.entity';
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { VerificationRequestRepositoryPort } from '../../application/ports/verification-request-repository.port';
import {
  RequestListFilters,
  RequestQueryPort,
  RequestSummary,
} from '../../application/ports/request-query.port';
import { Page, PageQuery, toSkipTake } from '../../application/ports/pagination';
import { PrismaService } from './prisma.service';
import type { VerificationRequest as PrismaRequestRow } from '@prisma/client';

export class PrismaVerificationRequestRepository
  implements VerificationRequestRepositoryPort, RequestQueryPort
{
  constructor(private readonly prisma: PrismaService) {}

  async save(request: VerificationRequest): Promise<void> {
    const props = request.toProps();
    await this.prisma.verificationRequest.upsert({
      where: { requestId: props.requestId },
      create: {
        requestId: props.requestId,
        customerId: props.customerId,
        tier: props.tier,
        workflowConfigVersion: props.workflowConfigVersion,
        currentStep: props.currentStep,
        status: props.status,
        initiatedBy: props.initiatedBy,
        expiresAt: props.expiresAt,
        completedAt: props.completedAt ?? null,
        retryOf: props.retryOf ?? null,
      },
      update: {
        currentStep: props.currentStep,
        status: props.status,
        completedAt: props.completedAt ?? null,
      },
    });
  }

  async findById(requestId: string): Promise<VerificationRequest | null> {
    const row = await this.prisma.verificationRequest.findUnique({ where: { requestId } });
    return row ? this.toDomain(row) : null;
  }

  async findLatestForCustomer(customerId: string): Promise<VerificationRequest | null> {
    const row = await this.prisma.verificationRequest.findFirst({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
    });
    return row ? this.toDomain(row) : null;
  }

  async findExpiring(before: Date): Promise<VerificationRequest[]> {
    const rows = await this.prisma.verificationRequest.findMany({
      where: { expiresAt: { lte: before }, completedAt: null },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async listRequests(query: PageQuery & RequestListFilters): Promise<Page<RequestSummary>> {
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.tier ? { tier: query.tier } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.verificationRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.verificationRequest.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        requestId: row.requestId,
        customerId: row.customerId,
        tier: row.tier as unknown as KycTier,
        status: row.status as unknown as VerificationStatus,
        currentStep: row.currentStep,
        createdAt: row.createdAt,
        completedAt: row.completedAt,
        expiresAt: row.expiresAt,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  private toDomain(row: PrismaRequestRow): VerificationRequest {
    return VerificationRequest.reconstitute({
      requestId: row.requestId,
      customerId: row.customerId,
      tier: row.tier as unknown as KycTier,
      workflowConfigVersion: row.workflowConfigVersion,
      currentStep: row.currentStep,
      status: row.status as unknown as VerificationStatus,
      initiatedBy: row.initiatedBy,
      createdAt: row.createdAt,
      completedAt: row.completedAt,
      expiresAt: row.expiresAt,
      retryOf: row.retryOf,
    });
  }
}
