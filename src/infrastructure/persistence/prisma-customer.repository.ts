// src/infrastructure/persistence/prisma-customer.repository.ts
import { Customer, RiskFactorBreakdown } from '../../domain/entities/customer.entity';
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { Jurisdiction } from '../../domain/value-objects/jurisdiction.enum';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { RiskScore } from '../../domain/value-objects/risk-score.vo';
import { CustomerRepositoryPort } from '../../application/ports/customer-repository.port';
import {
  CustomerListFilters,
  CustomerQueryPort,
  CustomerSummary,
} from '../../application/ports/customer-query.port';
import { Page, PageQuery, toSkipTake } from '../../application/ports/pagination';
import { PrismaService } from './prisma.service';
import type { Customer as PrismaCustomerRow } from '@prisma/client';

/**
 * Prisma-backed CustomerRepositoryPort. The only place in the codebase
 * that maps between the Prisma row shape (snake_case columns, Prisma enum
 * strings) and the domain Customer entity (Day 1) — no other layer should
 * ever import @prisma/client types directly, per ADR-001's hexagonal
 * boundary.
 */
export class PrismaCustomerRepository implements CustomerRepositoryPort, CustomerQueryPort {
  constructor(private readonly prisma: PrismaService) {}

  async save(customer: Customer): Promise<void> {
    const props = customer.toProps();
    await this.prisma.customer.upsert({
      where: { customerId: props.customerId },
      create: {
        customerId: props.customerId,
        externalId: props.externalId,
        fullNameEncrypted: props.fullNameEncrypted,
        dateOfBirthEncrypted: props.dateOfBirthEncrypted,
        identityAttributesEncrypted: props.identityAttributesEncrypted ?? null,
        kycTier: props.kycTier,
        jurisdiction: props.jurisdiction,
        kycStatus: props.kycStatus,
        riskScore: props.riskScore.getValue(),
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- eslint's type-aware check disagrees with tsc here: removing the cast fails `tsc --noEmit` with "Index signature for type 'string' is missing in type 'RiskFactorBreakdown'" against Prisma's InputJsonValue, even though eslint reports it as redundant. tsc is authoritative for build correctness.
        riskFactors: props.riskFactors as object,
        ckycKin: props.ckycKin ?? null,
        lastVerifiedAt: props.lastVerifiedAt ?? null,
        nextVerificationDue: props.nextVerificationDue ?? null,
      },
      update: {
        kycTier: props.kycTier,
        kycStatus: props.kycStatus,
        riskScore: props.riskScore.getValue(),
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- see justification above.
        riskFactors: props.riskFactors as object,
        ckycKin: props.ckycKin ?? null,
        lastVerifiedAt: props.lastVerifiedAt ?? null,
        nextVerificationDue: props.nextVerificationDue ?? null,
        updatedAt: new Date(),
      },
    });
  }

  async findById(customerId: string): Promise<Customer | null> {
    const row = await this.prisma.customer.findUnique({ where: { customerId } });
    return row ? this.toDomain(row) : null;
  }

  async findByExternalId(externalId: string): Promise<Customer | null> {
    const row = await this.prisma.customer.findUnique({ where: { externalId } });
    return row ? this.toDomain(row) : null;
  }

  async findByCkycKin(kin: string): Promise<Customer | null> {
    const row = await this.prisma.customer.findFirst({ where: { ckycKin: kin } });
    return row ? this.toDomain(row) : null;
  }

  async findDueForReVerification(asOf: Date): Promise<Customer[]> {
    const rows = await this.prisma.customer.findMany({
      where: { nextVerificationDue: { lte: asOf } },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async listCustomers(query: PageQuery & CustomerListFilters): Promise<Page<CustomerSummary>> {
    const where = {
      deletedAt: null,
      ...(query.q ? { externalId: { contains: query.q, mode: 'insensitive' as const } } : {}),
      ...(query.jurisdiction ? { jurisdiction: query.jurisdiction } : {}),
      ...(query.tier ? { kycTier: query.tier } : {}),
      ...(query.status ? { kycStatus: query.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.customer.count({ where }),
    ]);
    return {
      items: rows.map((row) => this.toSummary(row)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async getCustomerSummary(customerId: string): Promise<CustomerSummary | null> {
    const row = await this.prisma.customer.findUnique({ where: { customerId } });
    return row && !row.deletedAt ? this.toSummary(row) : null;
  }

  private toSummary(row: PrismaCustomerRow): CustomerSummary {
    return {
      customerId: row.customerId,
      externalId: row.externalId,
      jurisdiction: row.jurisdiction as unknown as Jurisdiction,
      kycTier: row.kycTier as unknown as KycTier,
      kycStatus: row.kycStatus as unknown as VerificationStatus,
      riskScore: row.riskScore,
      ckycKin: row.ckycKin,
      lastVerifiedAt: row.lastVerifiedAt,
      nextVerificationDue: row.nextVerificationDue,
      createdAt: row.createdAt,
    };
  }

  private toDomain(row: PrismaCustomerRow): Customer {
    return Customer.reconstitute({
      customerId: row.customerId,
      externalId: row.externalId,
      fullNameEncrypted: Buffer.from(row.fullNameEncrypted),
      dateOfBirthEncrypted: Buffer.from(row.dateOfBirthEncrypted),
      identityAttributesEncrypted: row.identityAttributesEncrypted
        ? Buffer.from(row.identityAttributesEncrypted)
        : null,
      kycTier: row.kycTier as unknown as KycTier,
      jurisdiction: row.jurisdiction as unknown as Jurisdiction,
      kycStatus: row.kycStatus as unknown as VerificationStatus,
      riskScore: RiskScore.create(row.riskScore),
      riskFactors: row.riskFactors as unknown as RiskFactorBreakdown,
      ckycKin: row.ckycKin,
      lastVerifiedAt: row.lastVerifiedAt,
      nextVerificationDue: row.nextVerificationDue,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
    });
  }
}
