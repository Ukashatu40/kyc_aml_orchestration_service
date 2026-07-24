console.log('Script starting...');

import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { dump } from 'js-yaml';
import { AppModule } from '../src/app.module';

/**
 * Generates docs/api/openapi.yaml from the actual Swagger decorators on
 * live controllers, rather than a hand-maintained parallel document that
 * can silently drift from the real DTOs/routes. Run via `npm run docs:openapi`.
 */
async function exportOpenApiSpec(): Promise<void> {
  console.log('exportOpenApiSpec() started');
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
    logger: ['error', 'warn'],
  });

  console.log('Nest app created successfully');
  const config = new DocumentBuilder()
    .setTitle('KYC/AML Orchestration Service')
    .setDescription(
      'BED-6D — Vendor-agnostic KYC/AML orchestration for QuickLend Financial Services. ' +
        'Implements RBI-aligned tiered KYC (Minimum/Full/EDD), envelope-encrypted document storage, ' +
        'and a tamper-evident audit trail. See /docs/architecture/ for diagrams and /docs/adr/ for design rationale.',
    )
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .addTag(
      'kyc',
      'KYC verification lifecycle — initiation, document upload, status, history, escalation',
    )
    .addTag('aml', 'AML/sanctions screening alert disposition')
    .addTag(
      'risk',
      'Risk scoring — retrieval and recalculation, including automatic EDD tier upgrade',
    )
    .addTag('data-erasure', 'DPDP Act Section 8(7) erasure requests')
    .addTag('webhooks', 'Inbound vendor webhook callbacks (HMAC-authenticated, not JWT)')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  const outDir = 'docs/api';
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  writeFileSync(`${outDir}/openapi.json`, JSON.stringify(document, null, 2));
  writeFileSync(`${outDir}/openapi.yaml`, dump(document));

  console.log(`OpenAPI spec written to ${outDir}/openapi.yaml and ${outDir}/openapi.json`);
  await app.close();
  process.exit(0);
}

exportOpenApiSpec().catch((err) => {
  console.error('Failed to export OpenAPI spec:', err);
  process.exit(1);
});
