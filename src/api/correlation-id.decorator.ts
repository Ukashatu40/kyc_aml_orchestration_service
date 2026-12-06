// src/api/correlation-id.decorator.ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

interface RequestWithCorrelationId {
  correlationId: string;
}

export const CorrelationId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<RequestWithCorrelationId>();
    return request.correlationId;
  },
);
