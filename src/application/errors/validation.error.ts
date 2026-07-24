// src/application/errors/validation.error.ts
/** Base class for every "the input was semantically invalid" error the filter maps to 400 — distinct from class-validator's DTO-level 400s, which are caught via the ValidationPipe/HttpException path instead. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}
