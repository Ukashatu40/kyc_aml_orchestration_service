// src/api/audit/audit.controller.ts
import { Body, Controller, Get, Inject, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { GenerateRbiInspectionReportUseCase } from '../../application/use-cases/generate-rbi-inspection-report.use-case';
import { RbiInspectionReportRequestDto } from './dto/rbi-report-request.dto';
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
  @ApiOperation({ summary: 'Audit trail for a customer (filterable)' })
  @ApiParam({ name: 'customerId' })
  async getCustomerAuditTrail(@Param('customerId') customerId: string) {
    const events = await this.auditRepository.findByCustomer(customerId);
    return {
      customerId,
      eventCount: events.length,
      events: events.map((e) => e.toProps()),
    };
  }

  @Get('chain-verify/:customerId')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @ApiOperation({ summary: 'Verify hash chain integrity for a customer' })
  @ApiParam({ name: 'customerId' })
  async verifyChain(@Param('customerId') customerId: string) {
    return this.auditRepository.verifyChainIntegrity(customerId);
  }

  @Post('report/rbi-inspection')
  @Roles('compliance_officer', 'ops_admin')
  @ApiOperation({ summary: 'Generate RBI inspection report for customer list' })
  @ApiResponse({ status: 201 })
  async generateRbiReport(@Body() body: RbiInspectionReportRequestDto) {
    const useCase = new GenerateRbiInspectionReportUseCase(this.auditRepository);
    return useCase.execute(body.customerIds);
  }

  @Get('request/:requestId/steps')
  @Roles('compliance_officer', 'ops_admin', 'system')
  @ApiOperation({ summary: 'All verification steps attempted for a request, per Scenario B4.5' })
  @ApiParam({ name: 'requestId' })
  async getRequestSteps(@Param('requestId') requestId: string) {
    return this.stepRepository.findByRequestId(requestId);
  }
}
