// src/infrastructure/demo/demo-customers.ts
import { PrismaService } from '../persistence/prisma.service';
import { EncryptionService } from '../encryption/encryption.service';
import { sealIdentity } from '../encryption/customer-identity.codec';

// Identity numbers are fictional. In simulated vendor mode a number ending 000
// is "not found" and one ending 999 is "no match"; these match.
export const DEMO_CUSTOMERS = [
  {
    externalId: 'demo-india-001',
    jurisdiction: 'INDIA',
    kycTier: 'MINIMUM',
    fullName: 'Asha Verma',
    attributes: { panNumber: 'ABCDE1234F', nationality: 'IN' },
  },
  {
    externalId: 'demo-nigeria-001',
    jurisdiction: 'NIGERIA',
    kycTier: 'CBN_TIER_1',
    fullName: 'Chidi Okafor',
    attributes: { bvn: '22222222221', nin: '33333333331', nationality: 'NG' },
  },
  {
    externalId: 'demo-nigeria-sanctioned',
    jurisdiction: 'NIGERIA',
    kycTier: 'CBN_TIER_1',
    // "Sanctioned" in the name triggers a simulated true sanctions match.
    fullName: 'Sanctioned Test Person',
    attributes: { bvn: '44444444441', nin: '55555555551', nationality: 'NG' },
  },
] as const;

/**
 * Creates the demo customers, sealed with the real EncryptionService exactly as production
 * customers would be. Idempotent per external id: an existing customer is left as it is.
 * `suffix` gives each run fresh external ids (used by tests).
 */
export async function seedDemoCustomers(
  prisma: PrismaService,
  encryption: EncryptionService,
  suffix = '',
): Promise<
  Array<{ externalId: string; customerId: string; jurisdiction: string; kycTier: string }>
> {
  const rows = [];
  for (const demo of DEMO_CUSTOMERS) {
    const sealed = await sealIdentity(encryption, {
      fullName: demo.fullName,
      dateOfBirth: '1990-01-01',
      ...demo.attributes,
    });
    const row = await prisma.customer.upsert({
      where: { externalId: `${demo.externalId}${suffix}` },
      update: {},
      create: {
        externalId: `${demo.externalId}${suffix}`,
        ...sealed,
        kycTier: demo.kycTier,
        jurisdiction: demo.jurisdiction,
        kycStatus: 'NOT_STARTED',
        riskScore: 10,
        riskFactors: {},
      },
    });
    rows.push({
      externalId: row.externalId,
      customerId: row.customerId,
      jurisdiction: demo.jurisdiction,
      kycTier: demo.kycTier,
    });
  }
  return rows;
}
