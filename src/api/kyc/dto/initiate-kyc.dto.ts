// src/api/kyc/dto/initiate-kyc.dto.ts
import { IsBoolean, IsNumber, IsOptional, IsUUID, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class InitiateKycRequestDto {
  @ApiProperty({ description: 'The customer to initiate KYC verification for' })
  @IsUUID()
  customerId!: string;

  @ApiProperty({
    required: false,
    default: 0,
    description:
      'Indian customers only: drives the Minimum/Full/EDD tier. Ignored for Nigerian customers, whose CBN tier comes from the BVN/NIN on file.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  loanAmountInr: number = 0;
  @ApiProperty({ required: false, default: false }) @IsOptional() @IsBoolean() isPep: boolean =
    false;
  @ApiProperty({ required: false, default: false })
  @IsOptional()
  @IsBoolean()
  isHighRiskJurisdiction: boolean = false;
}
