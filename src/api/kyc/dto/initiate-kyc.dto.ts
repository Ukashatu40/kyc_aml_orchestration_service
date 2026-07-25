// src/api/kyc/dto/initiate-kyc.dto.ts
import { IsBoolean, IsNumber, IsUUID, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class InitiateKycRequestDto {
  @ApiProperty({ description: 'The customer to initiate KYC verification for' })
  @IsUUID()
  customerId!: string;

  @ApiProperty() @IsNumber() @Min(0) loanAmountInr!: number;
  @ApiProperty() @IsBoolean() isPep!: boolean;
  @ApiProperty() @IsBoolean() isHighRiskJurisdiction!: boolean;
}
