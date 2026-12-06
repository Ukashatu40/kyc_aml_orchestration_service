// src/api/domain-exception.filter.ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { FastifyReply } from 'fastify';
import { NotFoundError } from '../application/errors/not-found.error';
import { ValidationError } from '../application/errors/validation.error';
import {
  VendorNormalisedError,
  HTTP_STATUS_BY_CATEGORY,
} from '../application/ports/internal-error';
import { InvalidTransitionError } from '../domain/state-machine/verification-state-machine';
import { redactSensitiveFields } from '../infrastructure/monitoring/pii-field-registry';

function codeForStatus(status: number): string {
  switch (status) {
    case 400:
    case 413:
    case 415:
    case 422:
      return 'VALIDATION_ERROR';
    case 401:
      return 'AUTHENTICATION_ERROR';
    case 403:
      return 'AUTHORISATION_ERROR';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'RATE_LIMITED';
    default:
      return 'HTTP_ERROR';
  }
}

/**
 * Single point where every domain/application-layer error is translated
 * into the spec's standardised Error Response Envelope (p.39). Checks
 * against shared BASE classes (NotFoundError, ValidationError) rather
 * than an ever-growing list of individual use-case error classes by
 * name — every current and future not-found/validation error
 * automatically resolves correctly without this filter needing a new
 * branch each time a use case is added. VendorNormalisedError and
 * InvalidTransitionError keep dedicated branches since their HTTP status
 * mapping is genuinely more specific than a flat 404/400 split.
 */
@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<{ correlationId?: string }>();
    const correlationId = request.correlationId ?? 'unknown';
    const timestamp = new Date().toISOString();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      // Our own exceptions carry { error: { code, message, ... } }. Nest's built-in ones
      // (403 from a guard, 404 for an unknown route) carry { error: 'Forbidden', message }
      // where `error` is a plain string, which must not be spread into the envelope.
      const errorBody =
        typeof body === 'object' &&
        body !== null &&
        'error' in body &&
        typeof body.error === 'object' &&
        body.error !== null
          ? (body as { error: Record<string, unknown> }).error
          : { code: codeForStatus(status), message: exception.message };
      response.status(status).send({ error: { ...errorBody, correlationId, timestamp } });
      return;
    }

    // Errors raised by Fastify itself (payload too large, malformed JSON, unsupported media type)
    // are not HttpExceptions; without this they would be reported as a 500.
    const fastifyStatus = (exception as { statusCode?: unknown } | null)?.statusCode;
    if (typeof fastifyStatus === 'number' && fastifyStatus >= 400 && fastifyStatus < 500) {
      response.status(fastifyStatus).send({
        error: {
          code: codeForStatus(fastifyStatus),
          message:
            fastifyStatus === 413
              ? 'Request body is too large'
              : 'The request could not be processed',
          correlationId,
          timestamp,
        },
      });
      return;
    }

    if (exception instanceof VendorNormalisedError) {
      response.status(HTTP_STATUS_BY_CATEGORY[exception.category]).send({
        error: {
          code: exception.category,
          message: `Vendor operation failed (${exception.vendorType})`,
          correlationId,
          timestamp,
        },
      });
      return;
    }

    if (exception instanceof InvalidTransitionError) {
      response.status(HttpStatus.CONFLICT).send({
        error: {
          code: 'CONFLICT',
          message: exception.message,
          details: [
            {
              field: 'status',
              reason: `Allowed events: ${exception.allowedEvents.join(', ') || '(none)'}`,
            },
          ],
          correlationId,
          timestamp,
        },
      });
      return;
    }

    if (exception instanceof NotFoundError) {
      response.status(HttpStatus.NOT_FOUND).send({
        error: { code: 'NOT_FOUND', message: exception.message, correlationId, timestamp },
      });
      return;
    }

    if (exception instanceof ValidationError) {
      response.status(HttpStatus.BAD_REQUEST).send({
        error: { code: 'VALIDATION_ERROR', message: exception.message, correlationId, timestamp },
      });
      return;
    }

    console.error(`[UNHANDLED] correlationId=${correlationId}`, redactSensitiveFields(exception));
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        correlationId,
        timestamp,
      },
    });
  }
}
