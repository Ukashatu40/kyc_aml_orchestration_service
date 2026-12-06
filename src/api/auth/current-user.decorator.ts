// src/api/auth/current-user.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { JwtPayload } from './jwt-payload.interface';
import { AuthenticatedRequest } from './authenticated-request.interface';

/** Extracts the authenticated actor's JWT payload — keeps controllers from ever touching `request.user` directly. Only ever wired on routes that run after JwtAuthGuard, which always populates `request.user` before this runs. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.user!;
  },
);
