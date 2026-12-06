// src/application/ports/customer-identity.port.ts
import { Customer } from '../../domain/entities/customer.entity';

/** Plaintext identity as vendors need it. Exists only transiently, in memory, at the vendor boundary. */
export interface CustomerIdentity {
  fullName: string;
  dateOfBirth: string;
  nationality?: string;
  address?: string;
  bvn?: string;
  nin?: string;
  panNumber?: string;
}

export interface CustomerIdentityPort {
  read(customer: Customer): Promise<CustomerIdentity>;
}

export class CustomerIdentityUnavailableError extends Error {
  constructor(customerId: string) {
    super(`Identity data for customer ${customerId} could not be read`);
    this.name = 'CustomerIdentityUnavailableError';
  }
}
