// src/api/aml/aml.controller.ts
import {
  Body,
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
import { DisposeAmlAlertUseCase } from '../../application/use-cases/dispose-aml-alert.use-case';
import { TriggerAmlScreeningUseCase } from '../../application/use-cases/trigger-aml-screening.use-case';
import { GetAmlScreeningResultUseCase } from '../../application/use-cases/get-aml-screening-result.use-case';
import { RegisterOngoingMonitoringUseCase } from '../../application/use-cases/register-ongoing-monitoring.use-case';
import { DisposeAlertRequestDto } from './dto/dispose-alert.dto';
import { TriggerAmlScreeningRequestDto } from './dto/trigger-screening.dto';
import { CurrentUser } from '../auth/current-user.decorator';
import { CorrelationId } from '../correlation-id.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { Roles } from '../auth/roles.decorator';
import { ClassifyAmlBatchUseCase } from '../../application/use-cases/classify-aml-batch.use-case';
import { ListAmlMatchesUseCase } from '../../application/use-cases/list-aml-matches.use-case';
import { ListAmlMatchesQueryDto } from './dto/list-matches.dto';
import { BatchClassifyRequestDto } from './dto/batch-classify.dto';
import {
  AmlMatchPageDto,
  BatchClassifyResultDto,
  DisposeResultDto,
  MonitoringRegisteredDto,
  ScreeningResultDto,
  ScreeningStartedDto,
} from '../response-models';

@ApiTags('aml')
@ApiBearerAuth()
@Controller('api/v1/aml')
export class AmlController {
  constructor(
    @Inject('DisposeAmlAlertUseCase') private readonly disposeAlert: DisposeAmlAlertUseCase,
    @Inject('TriggerAmlScreeningUseCase')
    private readonly triggerScreening: TriggerAmlScreeningUseCase,
    @Inject('GetAmlScreeningResultUseCase')
    private readonly getScreeningResult: GetAmlScreeningResultUseCase,
    @Inject('RegisterOngoingMonitoringUseCase')
    private readonly registerMonitoring: RegisterOngoingMonitoringUseCase,
    @Inject('ClassifyAmlBatchUseCase') private readonly classifyBatch: ClassifyAmlBatchUseCase,
    @Inject('ListAmlMatchesUseCase') private readonly listMatches: ListAmlMatchesUseCase,
  ) {}

  @Get('matches')
  @Roles('compliance_officer', 'ops_admin')
  @ApiOperation({ summary: 'Review queue: AML matches, optionally filtered by disposition' })
  @ApiResponse({ status: 200, type: AmlMatchPageDto })
  async matches(@Query() query: ListAmlMatchesQueryDto) {
    return this.listMatches.execute({
      page: query.page,
      pageSize: query.pageSize,
      disposition: query.disposition,
    });
  }

  @Post('screen')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Trigger AML screening for a customer' })
  @ApiResponse({ status: 201, type: ScreeningStartedDto })
  async screen(
    @Body() body: TriggerAmlScreeningRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.triggerScreening.execute({
      customerId: body.customerId,
      fullName: body.fullName,
      dateOfBirth: body.dateOfBirth,
      nationality: body.nationality,
      screeningType: body.screeningType,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Get('screen/:screeningId')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @ApiOperation({ summary: 'Get screening results with match details' })
  @ApiParam({ name: 'screeningId' })
  @ApiResponse({ status: 200, type: ScreeningResultDto })
  async getScreening(@Param('screeningId') screeningId: string) {
    return this.getScreeningResult.execute(screeningId);
  }

  @Post(':matchId/dispose')
  @Roles('compliance_officer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dispose an AML alert (clear/escalate)' })
  @ApiParam({ name: 'matchId' })
  @ApiResponse({ status: 200, type: DisposeResultDto })
  @ApiResponse({
    status: 400,
    description: 'Justification under 50 characters, or invalid disposition value',
  })
  @ApiResponse({ status: 404 })
  async dispose(
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body() body: DisposeAlertRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    await this.disposeAlert.execute({
      matchId,
      disposition: body.disposition,
      justification: body.justification,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
    return { matchId, disposition: body.disposition, correlationId };
  }

  @Post('monitor/:customerId')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Register customer for ongoing AML monitoring' })
  @ApiParam({ name: 'customerId' })
  @ApiResponse({ status: 201, type: MonitoringRegisteredDto })
  async monitor(
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.registerMonitoring.execute({
      customerId,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Post('batch-classify')
  @Roles('compliance_officer', 'ops_admin')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Batch-classify AML screening matches per Scenario B4.2 — auto-clear false positives, auto-freeze true matches, queue ambiguous matches for review',
  })
  @ApiResponse({ status: 201, type: BatchClassifyResultDto })
  async batchClassify(
    @Body() body: BatchClassifyRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.classifyBatch.execute({
      matches: body.matches,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }
}
