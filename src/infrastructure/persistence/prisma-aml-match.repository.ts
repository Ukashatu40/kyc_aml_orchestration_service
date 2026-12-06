// src/infrastructure/persistence/prisma-aml-match.repository.ts
import {
  AmlMatchRepositoryPort,
  MatchDisposition,
  NewAmlMatch,
  StoredAmlMatch,
} from '../../application/use-cases/dispose-aml-alert.use-case';
import { Page, PageQuery, toSkipTake } from '../../application/ports/pagination';
import { EncryptionService } from '../encryption/encryption.service';
import { encryptText } from '../encryption/envelope-codec';
import { PrismaService } from './prisma.service';
import type { AmlMatchDetail, AmlScreeningResult } from '@prisma/client';

type MatchRow = AmlMatchDetail & { screening: AmlScreeningResult };

/**
 * Prisma-backed match store. A match belongs to a screening run
 * (aml_screening_results); `screeningKey` is what groups matches from one run
 * under one parent row (the vendor reference for a live screening, a
 * `batch:<correlationId>` key for a batch classification). Disposition
 * justifications are envelope-encrypted into their BYTEA columns — the
 * plaintext also lives, by design, in the audit trail, which is the record of
 * who decided what.
 */
export class PrismaAmlMatchRepository implements AmlMatchRepositoryPort {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
  ) {}

  async recordMatch(match: NewAmlMatch): Promise<void> {
    const existing = await this.prisma.amlMatchDetail.findUnique({
      where: { matchId: match.matchId },
    });
    if (existing) return; // idempotent: re-running a batch must not duplicate matches

    const parent = await this.findOrCreateScreening(match);
    await this.prisma.amlMatchDetail.create({
      data: {
        matchId: match.matchId,
        screeningId: parent.screeningId,
        matchedList: match.matchedList,
        matchedName: match.matchedName,
        matchConfidence: match.matchConfidence,
        matchedAttributes: JSON.parse(JSON.stringify(match.matchedAttributes)) as object,
        riskScore: match.riskScore,
        disposition: match.disposition,
      },
    });
    await this.prisma.amlScreeningResult.update({
      where: { screeningId: parent.screeningId },
      data: {
        matchCount: { increment: 1 },
        highestRiskScore: Math.max(parent.highestRiskScore, match.riskScore),
        highestConfidence: Math.max(Number(parent.highestConfidence), match.matchConfidence),
      },
    });
  }

  async findMatchById(matchId: string): Promise<StoredAmlMatch | null> {
    const row = await this.prisma.amlMatchDetail.findUnique({
      where: { matchId },
      include: { screening: true },
    });
    return row ? this.toStored(row) : null;
  }

  async saveDisposition(params: {
    matchId: string;
    disposition: 'CLEARED' | 'ESCALATED';
    dispositionBy: string;
    justification: string;
    dispositionAt: Date;
  }): Promise<void> {
    const justification = await encryptText(this.encryption, params.justification);
    const updated = await this.prisma.amlMatchDetail.update({
      where: { matchId: params.matchId },
      data: {
        disposition: params.disposition,
        dispositionBy: params.dispositionBy,
        dispositionAt: params.dispositionAt,
        dispositionJustificationEncrypted: justification,
      },
    });
    await this.rollUpScreeningDisposition(updated.screeningId, params);
  }

  async listMatches(
    query: PageQuery & { disposition?: MatchDisposition },
  ): Promise<Page<StoredAmlMatch>> {
    const where = query.disposition ? { disposition: query.disposition } : {};
    const [rows, total] = await Promise.all([
      this.prisma.amlMatchDetail.findMany({
        where,
        include: { screening: true },
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.amlMatchDetail.count({ where }),
    ]);
    return {
      items: rows.map((row) => this.toStored(row)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  private async findOrCreateScreening(match: NewAmlMatch): Promise<AmlScreeningResult> {
    const found = await this.prisma.amlScreeningResult.findFirst({
      where: { customerId: match.customerId, vendorReferenceId: match.screeningKey },
    });
    if (found) return found;
    return this.prisma.amlScreeningResult.create({
      data: {
        customerId: match.customerId,
        vendorReferenceId: match.screeningKey,
        screeningType: 'COMBINED',
        matchCount: 0,
        highestRiskScore: 0,
        highestConfidence: 0,
      },
    });
  }

  /** Once no match in a screening still awaits a human, the screening itself takes a final disposition. */
  private async rollUpScreeningDisposition(
    screeningId: string,
    params: { disposition: 'CLEARED' | 'ESCALATED'; dispositionBy: string; dispositionAt: Date },
  ): Promise<void> {
    const open = await this.prisma.amlMatchDetail.count({
      where: { screeningId, disposition: { in: ['PENDING', 'UNDER_REVIEW'] } },
    });
    if (open > 0) return;
    const escalated = await this.prisma.amlMatchDetail.count({
      where: { screeningId, disposition: 'ESCALATED' },
    });
    await this.prisma.amlScreeningResult.update({
      where: { screeningId },
      data: {
        disposition: escalated > 0 ? 'ESCALATED' : 'CLEARED',
        dispositionBy: params.dispositionBy,
        dispositionAt: params.dispositionAt,
      },
    });
  }

  private toStored(row: MatchRow): StoredAmlMatch {
    return {
      matchId: row.matchId,
      customerId: row.screening.customerId,
      matchedName: row.matchedName,
      matchedList: row.matchedList,
      matchConfidence: Number(row.matchConfidence),
      riskScore: row.riskScore,
      disposition: row.disposition as MatchDisposition,
      dispositionBy: row.dispositionBy,
      dispositionAt: row.dispositionAt,
      createdAt: row.createdAt,
    };
  }
}
