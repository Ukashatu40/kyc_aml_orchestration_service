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

  const port = process.env.PORT ?? 4000;
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
