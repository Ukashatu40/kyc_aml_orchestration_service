import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/persistence/prisma.service';
import { EncryptionService } from '../src/infrastructure/encryption/encryption.service';
import { sealIdentity } from '../src/infrastructure/encryption/customer-identity.codec';

/**
 * Demo helpers for exploring the API (Swagger UI / the Postman collection).
 * The service deliberately has no login endpoint — authentication belongs to
 * the lending platform in front of it — so a demo needs a way to mint a
 * token for a role and a couple of customers to point requests at.
 *
 *   npm run demo -- seed             creates one India and one Nigeria customer
 *   npm run demo -- token <role>     prints a 24h JWT (compliance_officer | ops_admin | system | customer)
 *
 * Seeded customers are sealed with the real EncryptionService (envelope
 * encryption, local KMS), exactly as production customers would be, so the
 * full verification flow runs against them. Run the service with
 * VENDOR_MODE=simulated to take them all the way to VERIFIED.
 */
const ROLES = ['compliance_officer', 'ops_admin', 'system', 'customer'];

// Identity numbers are fictional. In simulated vendor mode a number ending 000
// is "not found" and one ending 999 is "no match"; these match.
const DEMO_CUSTOMERS = [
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

/** `unique` gives each seeded customer a fresh external id, so repeated runs (and tests) never share state. */
async function seed(unique: boolean): Promise<void> {
  const suffix = unique ? `-${randomUUID().slice(0, 8)}` : '';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const prisma = app.get(PrismaService);
    const encryption = app.get(EncryptionService);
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
      console.log(
        `${demo.jurisdiction.padEnd(8)} ${demo.kycTier.padEnd(11)} ${row.externalId.padEnd(24)} customerId=${row.customerId}`,
      );
    }
  } finally {
    await app.close();
  }
}

function token(role: string | undefined): void {
  if (!role || !ROLES.includes(role)) {
    console.error(`Usage: npm run demo -- token <${ROLES.join(' | ')}>`);
    process.exit(1);
  }
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    console.error('JWT_SECRET is not set');
    process.exit(1);
  }
  const jwt = new JwtService({ secret, signOptions: { expiresIn: '24h' } });
  console.log(jwt.sign({ sub: `demo-${role}`, actorType: 'USER', roles: [role] }));
}

async function main(): Promise<void> {
  const [command, arg] = process.argv.slice(2);
  if (command === 'seed') return seed(process.argv.includes('--unique'));
  if (command === 'token') return token(arg);
  console.error('Usage: npm run demo -- seed [--unique] | token <role>');
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
