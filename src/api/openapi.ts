// src/api/openapi.ts
import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { ErrorEnvelopeDto } from './response-models';

const ERROR_RESPONSES: Record<string, string> = {
  '400': 'Validation failed',
  '401': 'Missing, invalid or expired token',
  '403': 'Authenticated but not permitted for this role or resource',
  '404': "Resource not found (also returned when a customer asks for another customer's record)",
  '409': 'Request conflicts with the current state; details lists the allowed next events',
  '429': 'Rate limited',
  '500': 'Unexpected server error; quote the correlationId when reporting',
};

/**
 * One OpenAPI document builder shared by the running service and the
 * docs:openapi export, so the served and committed specs cannot drift. Adds a
 * single `bearer` scheme (what @ApiBearerAuth() references) and an
 * ErrorEnvelope response on every protected operation.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('KYC/AML Orchestration Service')
    .setDescription(
      'Vendor-agnostic KYC/AML orchestration for India (RBI tiers) and Nigeria (CBN tiers): ' +
        'envelope-encrypted documents, a hash-chained audit trail, AML disposition and NDPA/DPDP erasure. ' +
        'Vendors may be simulated; check GET /api/v1/health `vendorMode`.',
    )
    .setVersion('0.1.0')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'bearer')
    .addServer('/', 'Same origin')
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [ErrorEnvelopeDto],
  });

  // Vendor-issued ids (screeningId) are opaque strings; every other *Id path param is one of our UUIDs.
  const uuidParams = new Set(['customerId', 'requestId', 'matchId']);
  for (const pathItem of Object.values(document.paths)) {
    for (const op of Object.values(pathItem)) {
      if (typeof op !== 'object' || op === null || !('responses' in op)) continue;
      const operation = op as {
        security?: unknown[];
        responses: Record<string, unknown>;
      };
      for (const param of (
        op as { parameters?: Array<{ name: string; in: string; schema?: Record<string, unknown> }> }
      ).parameters ?? []) {
        if (param.in === 'path' && uuidParams.has(param.name) && param.schema) {
          param.schema.format = 'uuid';
        }
      }
      if (!operation.security?.length) continue;
      for (const [code, description] of Object.entries(ERROR_RESPONSES)) {
        operation.responses[code] ??= {
          description,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelopeDto' } },
          },
        };
      }
    }
  }
  return document;
}
