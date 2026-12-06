// src/api/data-erasure/dto/list-erasure.dto.ts
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQueryDto } from '../../pagination.dto';
import type { ErasureStatus } from '../../../application/ports/data-erasure-repository.port';

const STATUSES = [
  'RECEIVED',
  'EVALUATING',
  'PARTIALLY_EXECUTED',
  'SCHEDULED',
  'COMPLETED',
  'REJECTED',
] as const;

export class ListErasureRequestsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: STATUSES }) @IsOptional() @IsIn(STATUSES) status?: ErasureStatus;
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Customer tokens are always limited to their own customer, whatever is passed here',
  })
  @IsOptional()
  @IsUUID()
  customerId?: string;
}
