// src/api/customers/dto/customer.dto.ts
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PageQueryDto } from '../../pagination.dto';
import { Jurisdiction } from '../../../domain/value-objects/jurisdiction.enum';
import { KycTier } from '../../../domain/value-objects/kyc-tier.enum';
import { VerificationStatus } from '../../../domain/value-objects/verification-status.enum';

export class ListCustomersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Case-insensitive substring of the external customer ID' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: Jurisdiction })
  @IsOptional()
  @IsEnum(Jurisdiction)
  jurisdiction?: Jurisdiction;
  @ApiPropertyOptional({ enum: KycTier }) @IsOptional() @IsEnum(KycTier) tier?: KycTier;
  @ApiPropertyOptional({ enum: VerificationStatus })
  @IsOptional()
  @IsEnum(VerificationStatus)
  status?: VerificationStatus;
}

export class CustomerSummaryDto {
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty() externalId!: string;
  @ApiProperty({ enum: Jurisdiction }) jurisdiction!: Jurisdiction;
  @ApiProperty({ enum: KycTier }) kycTier!: KycTier;
  @ApiProperty({ enum: VerificationStatus }) kycStatus!: VerificationStatus;
  @ApiProperty({ minimum: 0, maximum: 100 }) riskScore!: number;
  @ApiProperty({ type: String, nullable: true }) ckycKin!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) lastVerifiedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  nextVerificationDue!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}

export class CustomerPageDto {
  @ApiProperty({ type: [CustomerSummaryDto] }) items!: CustomerSummaryDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
