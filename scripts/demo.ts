import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { randomBytes, randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/persistence/prisma.service';
import { EncryptionService } from '../src/infrastructure/encryption/encryption.service';
import { seedDemoCustomers } from '../src/infrastructure/demo/demo-customers';

/**
 * Demo helpers for exploring the API (Swagger UI / the Postman collection).
 * The service deliberately has no login endpoint — authentication belongs to
 * the lending platform in front of it — so a demo needs a way to mint a
 * token for a role and a couple of customers to point requests at.
 *
 *   npm run demo -- seed             creates one India and one Nigeria customer
 *   npm run demo -- token <role>     prints a 24h JWT (compliance_officer | ops_admin | system | customer)
 *   npm run demo -- keystore         prints a new KMS keystore for KMS_KEYSTORE_JSON (a secret)
 *
 * Seeded customers are sealed with the real EncryptionService (envelope
 * encryption, local KMS), exactly as production customers would be, so the
 * full verification flow runs against them. Run the service with
 * VENDOR_MODE=simulated to take them all the way to VERIFIED.
 */
const ROLES = ['compliance_officer', 'ops_admin', 'system', 'customer'];

/** `unique` gives each seeded customer a fresh external id, so repeated runs (and tests) never share state. */
async function seed(unique: boolean): Promise<void> {
  const suffix = unique ? `-${randomUUID().slice(0, 8)}` : '';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const rows = await seedDemoCustomers(
      app.get(PrismaService),
      app.get(EncryptionService),
      suffix,
    );
    for (const row of rows) {
      console.log(
        `${row.jurisdiction.padEnd(8)} ${row.kycTier.padEnd(11)} ${row.externalId.padEnd(24)} customerId=${row.customerId}`,
      );
    }
  } finally {
    await app.close();
  }
}

/**
 * Prints a fresh keystore as one line of JSON, for KMS_KEYSTORE_JSON on hosts without a
 * persistent disk (see docs/deployment.md). Treat the output as a secret.
 */
function keystore(): void {
  const key = randomBytes(32).toString('base64');
  console.log(JSON.stringify({ currentVersion: 'v1', keks: [{ version: 'v1', keyBase64: key }] }));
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
  if (command === 'keystore') return keystore();
  console.error('Usage: npm run demo -- seed [--unique] | token <role> | keystore');
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
