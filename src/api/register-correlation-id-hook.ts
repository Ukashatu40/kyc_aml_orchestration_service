// src/api/register-correlation-id-hook.ts
import { NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'crypto';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Registers correlation ID assignment as a genuine Fastify onRequest hook
 * rather than Nest's generic NestMiddleware abstraction. Under the
 * Fastify adapter, Nest's app.use()-based middleware pipeline
 * (MiddlewareConsumer.apply()) runs through Fastify's
 * Express-compatibility layer (the `middie` plugin), which hands
 * middleware functions the RAW Node http.IncomingMessage — a different
 * object from the FastifyRequest wrapper that guards, decorators, and
 * controllers actually receive via ExecutionContext.switchToHttp().getRequest().
 * A property set on the raw request in middleware is therefore invisible
 * everywhere else. A genuine Fastify onRequest hook, registered directly
 * on the underlying Fastify instance, receives that same FastifyRequest
 * wrapper — so a property set here is visible to everything downstream,
 * including guards that may reject the request before any Nest
 * interceptor would even run.
 */
export function registerCorrelationIdHook(app: NestFastifyApplication): void {
  app
    .getHttpAdapter()
    .getInstance()
    .addHook('onRequest', (request, reply, done) => {
      // Accept a caller-supplied id (the frontend BFF sends one per request) only if
      // it is a UUID, so arbitrary client text can never reach logs or audit records.
      const supplied = request.headers['x-request-id'];
      const correlationId =
        typeof supplied === 'string' && UUID_PATTERN.test(supplied) ? supplied : randomUUID();
      (request as unknown as { correlationId: string }).correlationId = correlationId;
      void reply.header('x-request-id', correlationId);
      done();
    });
}
