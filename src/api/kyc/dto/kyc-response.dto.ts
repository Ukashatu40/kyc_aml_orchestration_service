// src/api/kyc/dto/kyc-response.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import { DocumentType } from '../../../domain/value-objects/document-type.enum';
import { KycTier } from '../../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../../domain/value-objects/verification-status.enum';

export class InitiateKycResponseDto {
  @ApiProperty() requestId!: string;
  @ApiProperty({ enum: KycTier }) tier!: KycTier;
  @ApiProperty({ enum: VerificationStatus }) status!: VerificationStatus;
}

export class RequiredDocumentDto {
  @ApiProperty({ enum: DocumentType }) documentType!: DocumentType;
  @ApiProperty() mandatory!: boolean;
}

export class KycRequestSummaryDto {
  @ApiProperty() requestId!: string;
  @ApiProperty() customerId!: string;
  @ApiProperty({ enum: KycTier }) tier!: KycTier;
  @ApiProperty({ enum: VerificationStatus }) status!: VerificationStatus;
  @ApiProperty({
    enum: [
      'STARTING',
      'AWAITING_DOCUMENTS',
      'VERIFYING',
      'WAITING_ON_VENDOR',
      'AWAITING_VENDOR_RESPONSE',
      'UNDER_REVIEW',
      'VERIFIED',
      'REJECTED',
      'EXPIRED',
      'RE_VERIFICATION_REQUIRED',
      'SUSPENDED',
    ],
    description:
      'Coarse, customer-safe stage. WAITING_ON_VENDOR means a vendor outage, not a rejection.',
  })
  phase!: string;
  @ApiProperty({ description: 'Wording that is safe to show to the customer as-is' })
  customerMessage!: string;
  @ApiProperty({ type: String, nullable: true }) currentStep!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: Date | null;
  @ApiProperty({ format: 'date-time' }) expiresAt!: Date;
}

/** The full status of one request: the summary plus which documents are needed and on file. */
export class KycStatusResponseDto extends KycRequestSummaryDto {
  @ApiProperty({
    type: [RequiredDocumentDto],
    description: 'Documents this tier asks for. Empty for tiers that verify without documents.',
  })
  requiredDocuments!: RequiredDocumentDto[];
  @ApiProperty({
    enum: DocumentType,
    isArray: true,
    description: 'Document types already on file for the customer',
  })
  receivedDocuments!: DocumentType[];
}

export class ResumeVerificationResponseDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ enum: VerificationStatus }) status!: VerificationStatus;
  @ApiProperty({
    description:
      'True when the retry ended on another vendor outage and the request is still waiting',
  })
  retryPending!: boolean;
}

export class UploadDocumentResponseDto {
  @ApiProperty() documentId!: string;
  @ApiProperty({ enum: VerificationStatus }) requestStatus!: VerificationStatus;
  @ApiProperty() allRequiredDocumentsPresent!: boolean;
}

export class EscalateTierResponseDto {
  @ApiProperty({ enum: KycTier }) previousTier!: KycTier;
  @ApiProperty({ enum: KycTier }) newTier!: KycTier;
}
