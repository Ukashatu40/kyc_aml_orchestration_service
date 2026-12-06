// src/api/kyc/dto/list-requests.dto.ts
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageQueryDto } from '../../pagination.dto';
import { KycTier } from '../../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../../domain/value-objects/verification-status.enum';
import { KycRequestSummaryDto } from './kyc-response.dto';

export class ListKycRequestsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: VerificationStatus })
  @IsOptional()
  @IsEnum(VerificationStatus)
  status?: VerificationStatus;
  @ApiPropertyOptional({ enum: KycTier }) @IsOptional() @IsEnum(KycTier) tier?: KycTier;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() customerId?: string;
}

export class KycRequestPageDto {
  @ApiProperty({ type: [KycRequestSummaryDto] }) items!: KycRequestSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
