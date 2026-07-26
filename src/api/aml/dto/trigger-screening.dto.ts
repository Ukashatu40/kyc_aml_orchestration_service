// src/api/aml/dto/trigger-screening.dto.ts
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class TriggerAmlScreeningRequestDto {
  @ApiProperty() @IsUUID() customerId!: string;
  @ApiProperty() @IsString() fullName!: string;
  @ApiProperty() @IsString() dateOfBirth!: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() nationality?: string;
  @ApiProperty({ required: false, enum: ['SANCTIONS', 'PEP', 'ADVERSE_MEDIA', 'COMBINED'] })
  @IsOptional()
  @IsIn(['SANCTIONS', 'PEP', 'ADVERSE_MEDIA', 'COMBINED'])
  screeningType?: 'SANCTIONS' | 'PEP' | 'ADVERSE_MEDIA' | 'COMBINED';
}
