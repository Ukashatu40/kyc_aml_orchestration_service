// src/api/correlation-id.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { FastifyRequest, FastifyReply } from 'fastify';

interface RequestWithCorrelationId extends FastifyRequest {
  correlationId?: string;
}

/**
 * Assigns one correlation ID per incoming request (UUID v4, per the
 * spec's Correlation ID propagation requirement, p.45). Sets it directly
 * on the FastifyRequest object Nest hands to both middleware and route
 * handlers — NOT on req.raw, which is a different object reference under
 * Nest's Fastify adapter and is invisible to @CorrelationId()'s decorator
 * (ctx.switchToHttp().getRequest() returns the FastifyRequest wrapper,
 * not the raw Node http.IncomingMessage). Runs before guards/controllers
 * so it's available even on requests JwtAuthGuard rejects.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: RequestWithCorrelationId, _res: FastifyReply, next: () => void): void {
    req.correlationId = randomUUID();
    next();
  }
}
