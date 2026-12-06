// src/api/kyc/dto/manual-review.dto.ts
import { IsIn, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { MIN_JUSTIFICATION_LENGTH } from '../../../application/use-cases/dispose-aml-alert.use-case';
import type { ManualReviewDecision } from '../../../application/use-cases/record-manual-review.use-case';

export class ManualReviewRequestDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] })
  @IsIn(['APPROVE', 'REJECT'])
  decision!: ManualReviewDecision;

  @ApiProperty({ minLength: MIN_JUSTIFICATION_LENGTH })
  @IsString()
  @MinLength(MIN_JUSTIFICATION_LENGTH, {
    message: `justification must be at least ${MIN_JUSTIFICATION_LENGTH} characters`,
  })
  justification!: string;
}

export class ManualReviewResponseDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) decision!: ManualReviewDecision;
}
