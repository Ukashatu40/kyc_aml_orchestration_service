import { randomUUID } from 'crypto';
import { PrismaService } from '../../src/infrastructure/persistence/prisma.service';
import { PrismaAmlMatchRepository } from '../../src/infrastructure/persistence/prisma-aml-match.repository';
import { EncryptionService } from '../../src/infrastructure/encryption/encryption.service';
import { InMemoryKms } from '../../src/infrastructure/encryption/in-memory-kms';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

describe('PrismaAmlMatchRepository (integration)', () => {
  let prisma: PrismaService;
  let repository: PrismaAmlMatchRepository;
  let customerId: string;

  const newMatch = (disposition: 'PENDING' | 'UNDER_REVIEW', screeningKey: string) => ({
    matchId: randomUUID(),
    customerId,
    screeningKey,
    matchedName: 'Test Match',
    matchedList: 'UNSC',
    matchConfidence: 96.5,
    riskScore: 97,
    matchedAttributes: { nationality: 'XX' },
    disposition,
  });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    repository = new PrismaAmlMatchRepository(prisma, new EncryptionService(new InMemoryKms()));
    customerId = randomUUID();
    await prisma.customer.create({
      data: {
        customerId,
        externalId: `aml-repo-${customerId}`,
        fullNameEncrypted: Buffer.from('x'),
        dateOfBirthEncrypted: Buffer.from('x'),
        kycTier: 'FULL',
        kycStatus: 'VERIFIED',
        riskScore: 10,
        riskFactors: {},
      },
    });
  });

  afterAll(async () => {
    await prisma.amlMatchDetail.deleteMany({ where: { screening: { customerId } } });
    await prisma.amlScreeningResult.deleteMany({ where: { customerId } });
    await prisma.customer.delete({ where: { customerId } });
    await prisma.$disconnect();
  });

  it('lists recorded matches by disposition and ignores a repeated record of the same match', async () => {
    const pending = newMatch('PENDING', 'run-1');
    const review = newMatch('UNDER_REVIEW', 'run-1');
    await repository.recordMatch(pending);
    await repository.recordMatch(review);
    await repository.recordMatch(pending);

    const queue = await repository.listMatches({ page: 1, pageSize: 50, disposition: 'PENDING' });
    expect(queue.items.filter((m) => m.matchId === pending.matchId)).toHaveLength(1);
    const underReview = await repository.listMatches({
      page: 1,
      pageSize: 50,
      disposition: 'UNDER_REVIEW',
    });
    expect(underReview.items.map((m) => m.matchId)).toContain(review.matchId);
  });

  it('persists a disposition, removes the match from the pending queue, and stores the justification encrypted', async () => {
    const match = newMatch('PENDING', 'run-2');
    await repository.recordMatch(match);
    const justification = 'Different date of birth and nationality; confirmed false positive.';

    await repository.saveDisposition({
      matchId: match.matchId,
      disposition: 'CLEARED',
      dispositionBy: 'officer-1',
      justification,
      dispositionAt: new Date(),
    });

    const stored = await repository.findMatchById(match.matchId);
    expect(stored).toMatchObject({ disposition: 'CLEARED', dispositionBy: 'officer-1' });
    expect(stored?.dispositionAt).toBeInstanceOf(Date);

    const pending = await repository.listMatches({ page: 1, pageSize: 50, disposition: 'PENDING' });
    expect(pending.items.map((m) => m.matchId)).not.toContain(match.matchId);

    const raw = await prisma.amlMatchDetail.findUniqueOrThrow({
      where: { matchId: match.matchId },
    });
    expect(Buffer.from(raw.dispositionJustificationEncrypted!).toString('utf-8')).not.toContain(
      'false positive',
    );
  });
});
