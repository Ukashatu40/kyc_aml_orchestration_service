// src/api/audit/audit.controller.ts
import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GenerateRbiInspectionReportUseCase } from '../../application/use-cases/generate-rbi-inspection-report.use-case';
import { RbiInspectionReportRequestDto } from './dto/rbi-report-request.dto';
import { AuditTrailQueryDto } from './dto/audit-query.dto';
import {
  AuditTrailPageDto,
  ChainVerifyDto,
  RbiReportDto,
  VerificationStepDto,
} from '../response-models';
import { Roles } from '../auth/roles.decorator';
import {
  AUDIT_TRAIL_PORT,
  VERIFICATION_STEP_REPOSITORY,
} from '../../infrastructure/persistence/tokens';
import { PrismaAuditEventRepository } from '../../infrastructure/audit/prisma-audit-event.repository';
import { VerificationStepRepositoryPort } from '../../application/ports/verification-step-repository.port';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('api/v1/audit')
export class AuditController {
  constructor(
    // Injected as the concrete class rather than AuditTrailPort — see
    // GetKycHistoryUseCase's docstring note (Day 5): AuditTrailPort as
    // currently defined only exposes recordEvent(); the query methods
    // (findByCustomer, verifyChainIntegrity) live on the concrete
    // PrismaAuditEventRepository. Widening the port interface to include
    // reads is a reasonable future cleanup but out of scope for this fix.
    @Inject(AUDIT_TRAIL_PORT) private readonly auditRepository: PrismaAuditEventRepository,
    @Inject(VERIFICATION_STEP_REPOSITORY)
    private readonly stepRepository: VerificationStepRepositoryPort,
  ) {}

  @Get('customer/:customerId')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @ApiOperation({
    summary:
      "A customer's audit trail in chain order, paginated and filterable by event type, actor and date range",
  })
  @ApiParam({ name: 'customerId' })
  @ApiResponse({ status: 200, type: AuditTrailPageDto })
  async getCustomerAuditTrail(
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Query() query: AuditTrailQueryDto,
  ) {
    const { events, total } = await this.auditRepository.findByCustomerPage(
      customerId,
      {
        eventType: query.eventType,
        actorId: query.actorId,
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
      },
      { page: query.page, pageSize: query.pageSize },
    );
    return {
      customerId,
      eventCount: total,
      page: query.page,
      pageSize: query.pageSize,
      events: events.map((e) => e.toProps()),
    };
  }

  @Get('chain-verify/:customerId')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @ApiOperation({ summary: 'Verify hash chain integrity for a customer' })
  @ApiParam({ name: 'customerId' })
  @ApiResponse({ status: 200, type: ChainVerifyDto })
  async verifyChain(@Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.auditRepository.verifyChainIntegrity(customerId);
  }

  @Post('report/rbi-inspection')
  @Roles('compliance_officer', 'ops_admin')
  @ApiOperation({ summary: 'Generate RBI inspection report for customer list' })
  @ApiResponse({ status: 201, type: RbiReportDto })
  async generateRbiReport(@Body() body: RbiInspectionReportRequestDto) {
    const useCase = new GenerateRbiInspectionReportUseCase(this.auditRepository);
    return useCase.execute(body.customerIds);
  }

  @Get('request/:requestId/steps')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @ApiOperation({ summary: 'All verification steps attempted for a request, per Scenario B4.5' })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 200, type: [VerificationStepDto] })
  async getRequestSteps(@Param('requestId', ParseUUIDPipe) requestId: string) {
    return this.stepRepository.findByRequestId(requestId);
  }
}
