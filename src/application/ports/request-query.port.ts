// src/application/ports/request-query.port.ts
import { KycTier } from '../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { Page, PageQuery } from './pagination';

export interface RequestSummary {
  requestId: string;
  customerId: string;
  tier: KycTier;
  status: VerificationStatus;
  currentStep: string | null;
  createdAt: Date;
  completedAt: Date | null;
  expiresAt: Date;
}

export interface RequestListFilters {
  status?: VerificationStatus;
  tier?: KycTier;
  customerId?: string;
}

export interface RequestQueryPort {
  listRequests(query: PageQuery & RequestListFilters): Promise<Page<RequestSummary>>;
}
