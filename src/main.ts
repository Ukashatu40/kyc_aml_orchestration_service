import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { ValidationPipe, BadRequestException } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { buildOpenApiDocument } from './api/openapi';
import { HTTP_BODY_LIMIT_BYTES } from './api/limits';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './api/domain-exception.filter';
import { registerCorrelationIdHook } from './api/register-correlation-id-hook';
import { PII_REDACT_PATHS } from './infrastructure/monitoring/pii-field-registry';
import { PrismaService } from './infrastructure/persistence/prisma.service';
import { EncryptionService } from './infrastructure/encryption/encryption.service';
import { seedDemoCustomers } from './infrastructure/demo/demo-customers';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      bodyLimit: HTTP_BODY_LIMIT_BYTES,
      logger: {
        redact: {
          paths: [...PII_REDACT_PATHS],
          censor: '[REDACTED]',
        },
      },
    }),
  );

  registerCorrelationIdHook(app);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (validationErrors) =>
        new BadRequestException({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request validation failed',
            details: validationErrors.map((e) => ({
              field: e.property,
              reason: Object.values(e.constraints ?? {}).join(', '),
            })),
          },
        }),
    }),
  );

  app.useGlobalFilters(new DomainExceptionFilter());

  const document = buildOpenApiDocument(app);
  SwaggerModule.setup('docs', app, document);

  await seedDemoOnBoot(app);

  const port = process.env.PORT ?? 4000;
  await app.listen(port, '0.0.0.0');
}

/**
 * Hosted demos have no shell to run `npm run demo -- seed`, so with DEMO_SEED_ON_BOOT=true the
 * service seeds the demo customers itself, once, when it finds no customers at all. Off unless
 * set; never use it on a deployment that holds real data.
 */
async function seedDemoOnBoot(app: NestFastifyApplication): Promise<void> {
  if (process.env.DEMO_SEED_ON_BOOT !== 'true') return;
  const prisma = app.get(PrismaService);
  if ((await prisma.customer.count()) > 0) return;
  const rows = await seedDemoCustomers(prisma, app.get(EncryptionService));
  console.log(
    `[demo] seeded ${rows.length} demo customers: ${rows.map((r) => r.externalId).join(', ')}`,
  );
}

void bootstrap();
