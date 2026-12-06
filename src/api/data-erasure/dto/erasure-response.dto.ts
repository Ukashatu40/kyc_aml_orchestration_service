import { ApiProperty } from '@nestjs/swagger';

export class LegalHoldDto {
  @ApiProperty() holdType!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) expiryDate!: Date | null;
}

export class DataErasureResponseDto {
  @ApiProperty() requestId!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: [LegalHoldDto] }) legalHolds!: LegalHoldDto[];
  @ApiProperty({ type: [String] }) eligibleDataCategories!: string[];
  @ApiProperty({ type: [String] }) retainedDataCategories!: string[];
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  scheduledCompletionDate!: Date | null;
  @ApiProperty() customerResponse!: string;
}
