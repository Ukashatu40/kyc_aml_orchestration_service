// src/api/auth/authenticated-request.interface.ts
import { JwtPayload } from './jwt-payload.interface';

/**
 * The narrow slice of FastifyRequest that guards/decorators in this module
 * actually touch — passed as the generic to `getRequest<T>()` instead of
 * letting it default to `any`, per every `switchToHttp().getRequest()` call
 * site across auth. `user` is optional because it's only present once
 * JwtAuthGuard has run and attached it.
 */
export interface AuthenticatedRequest {
  headers: Record<string, string | undefined>;
  user?: JwtPayload;
}
