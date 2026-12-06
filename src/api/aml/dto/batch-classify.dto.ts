// src/api/aml/dto/batch-classify.dto.ts
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BatchMatchDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() matchId!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() customerId!: string;
  @ApiProperty() @IsString() @MaxLength(300) matchedName!: string;
  @ApiProperty() @IsString() @MaxLength(100) matchedList!: string;
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  matchConfidencePercent!: number;
}

export class BatchClassifyRequestDto {
  @ApiProperty({ type: [BatchMatchDto], minItems: 1, maxItems: 1000 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => BatchMatchDto)
  matches!: BatchMatchDto[];
}
