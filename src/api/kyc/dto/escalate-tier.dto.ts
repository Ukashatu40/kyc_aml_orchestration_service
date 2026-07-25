// src/api/kyc/dto/escalate-tier.dto.ts
import { IsEnum, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { KycTier } from '../../../domain/value-objects/kyc-tier.enum';

export class EscalateTierRequestDto {
  @ApiProperty({ enum: KycTier }) @IsEnum(KycTier) targetTier!: KycTier;
  @ApiProperty({
    minLength: 10,
    description: 'Reason for manual escalation, required for audit traceability',
  })
  @IsString()
  @MinLength(10)
  reason!: string;
}
