// src/api/aml/aml.controller.ts
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post } from '@nestjs/common';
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
  ) {}

  @Post('screen')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Trigger AML screening for a customer' })
  @ApiResponse({ status: 201 })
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
  async getScreening(@Param('screeningId') screeningId: string) {
    return this.getScreeningResult.execute(screeningId);
  }

  @Post(':matchId/dispose')
  @Roles('compliance_officer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dispose an AML alert (clear/escalate)' })
  @ApiParam({ name: 'matchId' })
  @ApiResponse({ status: 200 })
  @ApiResponse({
    status: 400,
    description: 'Justification under 50 characters, or invalid disposition value',
  })
  @ApiResponse({ status: 404 })
  async dispose(
    @Param('matchId') matchId: string,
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
  async monitor(
    @Param('customerId') customerId: string,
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
}
