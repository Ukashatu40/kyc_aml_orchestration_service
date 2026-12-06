// src/application/ports/customer-query.port.ts
import { Jurisdiction } from '../../domain/value-objects/jurisdiction.enum';
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { Page, PageQuery } from './pagination';

/**
 * Read model for staff screens. Deliberately has no name or date of birth:
 * those are stored encrypted and no read path in this service returns them.
 */
export interface CustomerSummary {
  customerId: string;
  externalId: string;
  jurisdiction: Jurisdiction;
  kycTier: KycTier;
  kycStatus: VerificationStatus;
  riskScore: number;
  ckycKin: string | null;
  lastVerifiedAt: Date | null;
  nextVerificationDue: Date | null;
  createdAt: Date;
}

export interface CustomerListFilters {
  /** Case-insensitive substring match on the lending platform's external customer ID. */
  q?: string;
  jurisdiction?: Jurisdiction;
  tier?: KycTier;
  status?: VerificationStatus;
}

export interface CustomerQueryPort {
  listCustomers(query: PageQuery & CustomerListFilters): Promise<Page<CustomerSummary>>;
  getCustomerSummary(customerId: string): Promise<CustomerSummary | null>;
}
