// src/api/data-erasure/data-erasure.controller.ts
import {
  Body,
  ForbiddenException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { RequestDataErasureUseCase } from '../../application/use-cases/request-data-erasure.use-case';
import { SubmitErasureRequestUseCase } from '../../application/use-cases/submit-erasure-request.use-case';
import { customerScope } from '../auth/customer-scope';
import { DataErasureRepositoryPort } from '../../application/ports/data-erasure-repository.port';
import { CurrentUser } from '../auth/current-user.decorator';
import { CorrelationId } from '../correlation-id.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { Roles } from '../auth/roles.decorator';
import { DATA_ERASURE_REPOSITORY } from '../shared.tokens';
import { DataErasureResponseDto } from './dto/erasure-response.dto';
import { NotFoundError } from '../../application/errors/not-found.error';
import { ListErasureRequestsQueryDto } from './dto/list-erasure.dto';
import { ErasureLodgedDto, ErasurePageDto, ErasureRecordDto } from '../response-models';

class DataErasureRequestDto {
  @ApiProperty() @IsUUID() customerId!: string;
  @ApiProperty({
    required: false,
    format: 'uuid',
    description: 'Execute a request a customer already lodged (status RECEIVED)',
  })
  @IsOptional()
  @IsUUID()
  requestId?: string;
  @ApiProperty({ required: false, type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  relationshipEndDate?: Date;
  @ApiProperty() @IsBoolean() hasActiveLoans!: boolean;
  @ApiProperty() @IsBoolean() hasOpenInvestigations!: boolean;
  @ApiProperty() @IsBoolean() hasPendingLitigation!: boolean;
}

class SubmitErasureRequestDto {
  @ApiProperty() @IsUUID() customerId!: string;
}

@ApiTags('data-erasure')
@ApiBearerAuth()
@Controller('api/v1/data')
export class DataErasureController {
  constructor(
    @Inject('RequestDataErasureUseCase') private readonly requestErasure: RequestDataErasureUseCase,
    @Inject('SubmitErasureRequestUseCase')
    private readonly submitErasure: SubmitErasureRequestUseCase,
    @Inject(DATA_ERASURE_REPOSITORY) private readonly erasureRepository: DataErasureRepositoryPort,
  ) {}

  @Post('erasure-request/submit')
  @Roles('customer', 'compliance_officer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Lodge a data erasure request. It is evaluated against legal holds and executed by a compliance officer.',
  })
  @ApiResponse({ status: 201, type: ErasureLodgedDto })
  async lodge(
    @Body() body: SubmitErasureRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    const scope = customerScope(user);
    if (scope && body.customerId !== scope) {
      throw new ForbiddenException({
        error: {
          code: 'AUTHORISATION_ERROR',
          message: 'You may only lodge a request for yourself',
        },
      });
    }
    return this.submitErasure.execute({
      customerId: body.customerId,
      requestorId: user.sub,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Post('erasure-request')
  @Roles('compliance_officer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Evaluate and execute a data erasure request against legal holds (DPDP Act in India, NDPA in Nigeria — per customer jurisdiction). Pass requestId to execute a request a customer lodged.',
  })
  @ApiResponse({ status: 201, type: DataErasureResponseDto })
  async submit(
    @Body() body: DataErasureRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.requestErasure.execute({
      customerId: body.customerId,
      requestorId: user.sub,
      relationshipEndDate: body.relationshipEndDate ?? null,
      hasActiveLoans: body.hasActiveLoans,
      hasOpenInvestigations: body.hasOpenInvestigations,
      hasPendingLitigation: body.hasPendingLitigation,
      existingRequestId: body.requestId,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Get('erasure-requests')
  @Roles('compliance_officer', 'customer')
  @ApiOperation({
    summary:
      'List erasure requests, newest first, optionally by status. Customer tokens see only their own.',
  })
  @ApiResponse({ status: 200, type: ErasurePageDto })
  list(@Query() query: ListErasureRequestsQueryDto, @CurrentUser() user: JwtPayload) {
    const scope = customerScope(user);
    return this.erasureRepository.list(scope ? { ...query, customerId: scope } : query);
  }

  @Get('erasure-request/:requestId')
  @Roles('compliance_officer', 'customer')
  @ApiOperation({ summary: 'Check erasure request status' })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 200, type: ErasureRecordDto })
  async status(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const record = await this.erasureRepository.findById(requestId);
    const scope = customerScope(user);
    if (!record || (scope && record.customerId !== scope))
      throw new NotFoundError(`No erasure request found with ID ${requestId}`);
    return record;
  }
}
