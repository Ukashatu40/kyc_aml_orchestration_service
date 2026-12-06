// src/api/auth/customer-scope.ts
import { ForbiddenException } from '@nestjs/common';
import { JwtPayload } from './jwt-payload.interface';

const STAFF_ROLES = ['compliance_officer', 'ops_admin', 'system'];

/**
 * Returns the one customerId a caller is confined to, or undefined for staff
 * (who may act on any customer). A token that is customer-only but names no
 * customer is refused outright rather than treated as unrestricted — failing
 * open here would reintroduce the "any customer token reaches any customer"
 * hole this exists to close.
 */
export function customerScope(user: JwtPayload): string | undefined {
  if (user.roles.some((role) => STAFF_ROLES.includes(role))) return undefined;
  if (!user.roles.includes('customer')) return undefined;
  if (!user.customerId) {
    throw new ForbiddenException({
      error: {
        code: 'AUTHORISATION_ERROR',
        message: 'Customer token is not bound to a customer',
      },
    });
  }
  return user.customerId;
}
