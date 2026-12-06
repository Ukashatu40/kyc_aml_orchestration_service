import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { writeFileSync, mkdirSync, existsSync } from 'fs';
import { dump } from 'js-yaml';
import { AppModule } from '../src/app.module';
import { buildOpenApiDocument } from '../src/api/openapi';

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
  const document = buildOpenApiDocument(app);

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
