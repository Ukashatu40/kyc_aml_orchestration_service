import { ApiProperty } from '@nestjs/swagger';

export class RiskScoreResponseDto {
  @ApiProperty() customerId!: string;
  @ApiProperty() riskScore!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } }) riskFactors!: Record<
    string,
    number
  >;
  @ApiProperty() exceedsEddThreshold!: boolean;
}

export class RecalculateRiskResponseDto {
  @ApiProperty() previousScore!: number;
  @ApiProperty() newScore!: number;
  @ApiProperty() tierUpgraded!: boolean;
  @ApiProperty() previousTier!: string;
  @ApiProperty() newTier!: string;
  @ApiProperty() correlationId!: string;
}
