// src/api/audit/dto/rbi-report-request.dto.ts
import { ArrayMinSize, ArrayMaxSize, IsArray, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RbiInspectionReportRequestDto {
  @ApiProperty({
    type: [String],
    description:
      'Customer IDs to include in the report — per spec, an RBI inspection typically requests 50 randomly selected customers',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  customerIds!: string[];
}
