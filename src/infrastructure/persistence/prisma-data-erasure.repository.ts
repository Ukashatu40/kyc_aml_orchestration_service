// src/infrastructure/persistence/prisma-data-erasure.repository.ts
import {
  DataErasureRepositoryPort,
  DataErasureRequestRecord,
  ErasureStatus,
} from '../../application/ports/data-erasure-repository.port';
import { Page, PageQuery, toSkipTake } from '../../application/ports/pagination';
import { DataCategory } from '../../domain/data-erasure/data-category';
import { LegalHold, LegalHoldType } from '../../domain/data-erasure/legal-hold-evaluator';
import { PrismaService } from './prisma.service';
import type { DataErasureRequest as PrismaErasureRow } from '@prisma/client';

interface StoredHold {
  holdType: LegalHoldType;
  reason: string;
  expiryDate: string | null;
}

/** Erasure requests used to live in memory and vanished on restart — an erasure record is a regulatory artefact, so it is persisted. */
export class PrismaDataErasureRepository implements DataErasureRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async save(record: DataErasureRequestRecord): Promise<void> {
    const data = {
      customerId: record.customerId,
      requestorId: record.requestorId,
      requestDate: record.requestDate,
      status: record.status,
      legalHolds: record.legalHolds.map((hold) => ({
        holdType: hold.holdType,
        reason: hold.reason,
        expiryDate: hold.expiryDate ? hold.expiryDate.toISOString() : null,
      })) as object[],
      eligibleDataCategories: record.eligibleDataCategories as string[],
      anonymisedDataCategories: (record.anonymisedDataCategories as string[] | null) ?? undefined,
      scheduledCompletionDate: record.scheduledCompletionDate,
      responseSentAt: record.responseSentAt,
      completedAt: record.completedAt,
    };
    await this.prisma.dataErasureRequest.upsert({
      where: { requestId: record.requestId },
      create: { requestId: record.requestId, ...data },
      update: data,
    });
  }

  async findById(requestId: string): Promise<DataErasureRequestRecord | null> {
    const row = await this.prisma.dataErasureRequest.findUnique({ where: { requestId } });
    return row ? this.toRecord(row) : null;
  }

  async list(
    query: PageQuery & { status?: ErasureStatus; customerId?: string },
  ): Promise<Page<DataErasureRequestRecord>> {
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.dataErasureRequest.findMany({
        where,
        orderBy: { requestDate: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.dataErasureRequest.count({ where }),
    ]);
    return {
      items: rows.map((row) => this.toRecord(row)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  private toRecord(row: PrismaErasureRow): DataErasureRequestRecord {
    const holds = (row.legalHolds as unknown as StoredHold[]).map((hold): LegalHold => ({
      holdType: hold.holdType,
      reason: hold.reason,
      expiryDate: hold.expiryDate ? new Date(hold.expiryDate) : null,
    }));
    return {
      requestId: row.requestId,
      customerId: row.customerId,
      requestorId: row.requestorId,
      requestDate: row.requestDate,
      status: row.status,
      legalHolds: holds,
      eligibleDataCategories: row.eligibleDataCategories as unknown as DataCategory[],
      anonymisedDataCategories: row.anonymisedDataCategories as unknown as DataCategory[] | null,
      scheduledCompletionDate: row.scheduledCompletionDate,
      responseSentAt: row.responseSentAt,
      completedAt: row.completedAt,
    };
  }
}
