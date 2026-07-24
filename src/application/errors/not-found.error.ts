// src/application/errors/not-found.error.ts
/**
 * Base class for every "the requested resource does not exist" error
 * across use cases. DomainExceptionFilter checks against THIS base class
 * (not individual subclasses by name) — every current and future
 * not-found error automatically maps to 404 without the filter needing to
 * know about it individually. Fixes the class-identity collision where
 * two unrelated use cases each defined their own same-named
 * CustomerNotFoundError that the filter could only recognize one of.
 */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}
