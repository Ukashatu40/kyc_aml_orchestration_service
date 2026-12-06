// src/api/aml/dto/list-matches.dto.ts
import { IsIn, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQueryDto } from '../../pagination.dto';
import type { MatchDisposition } from '../../../application/use-cases/dispose-aml-alert.use-case';

const DISPOSITIONS = ['PENDING', 'CLEARED', 'ESCALATED', 'UNDER_REVIEW'] as const;

export class ListAmlMatchesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: DISPOSITIONS })
  @IsOptional()
  @IsIn(DISPOSITIONS)
  disposition?: MatchDisposition;
}
