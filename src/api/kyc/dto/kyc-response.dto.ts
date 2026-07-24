// src/api/kyc/dto/kyc-response.dto.ts
import { ApiProperty } from '@nestjs/swagger';
import { KycTier } from '../../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../../domain/value-objects/verification-status.enum';

export class InitiateKycResponseDto {
  @ApiProperty() requestId!: string;
  @ApiProperty({ enum: KycTier }) tier!: KycTier;
  @ApiProperty({ enum: VerificationStatus }) status!: VerificationStatus;
}

export class KycStatusResponseDto {
  @ApiProperty() requestId!: string;
  @ApiProperty() customerId!: string;
  @ApiProperty({ enum: KycTier }) tier!: KycTier;
  @ApiProperty({ enum: VerificationStatus }) status!: VerificationStatus;
  @ApiProperty({ nullable: true }) currentStep!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ nullable: true }) completedAt!: Date | null;
  @ApiProperty() expiresAt!: Date;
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
