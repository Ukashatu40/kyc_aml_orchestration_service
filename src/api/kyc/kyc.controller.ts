// src/api/kyc/kyc.controller.ts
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
import { InitiateKycUseCase } from '../../application/use-cases/initiate-kyc.use-case';
import { UploadKycDocumentUseCase } from '../../application/use-cases/upload-kyc-document.use-case';
import { GetKycStatusUseCase } from '../../application/use-cases/get-kyc-status.use-case';
import { GetKycHistoryUseCase } from '../../application/use-cases/get-kyc-history.use-case';
import { InitiateKycRequestDto } from './dto/initiate-kyc.dto';
import { CurrentUser } from '../auth/current-user.decorator';
import { CorrelationId } from '../correlation-id.decorator';
import { JwtPayload } from '../auth/jwt-payload.interface';
import { Roles } from '../auth/roles.decorator';
import { customerScope } from '../auth/customer-scope';
import { DocumentType } from '../../domain/value-objects/document-type.enum';
import { EscalateKycTierUseCase } from '../../application/use-cases/escalate-kyc-tier.use-case';
import { ResumeVerificationUseCase } from '../../application/use-cases/resume-verification.use-case';
import { RecordManualReviewUseCase } from '../../application/use-cases/record-manual-review.use-case';
import { KycHistoryDto } from '../response-models';
import { ManualReviewRequestDto, ManualReviewResponseDto } from './dto/manual-review.dto';
import {
  EscalateTierResponseDto,
  InitiateKycResponseDto,
  KycStatusResponseDto,
  UploadDocumentResponseDto,
  ResumeVerificationResponseDto,
} from './dto/kyc-response.dto';
import { UploadDocumentRequestDto } from './dto/upload-document.dto';
import { EscalateTierRequestDto } from './dto/escalate-tier.dto';
import { KycRequestPageDto, ListKycRequestsQueryDto } from './dto/list-requests.dto';
import { REQUEST_QUERY } from '../../infrastructure/persistence/tokens';
import { RequestQueryPort } from '../../application/ports/request-query.port';

/**
 * Thin per the same discipline as RiskController: every method is
 * authenticate (global guards) -> validate (DTOs) -> invoke exactly one
 * use case -> return. All orchestration (tier selection, state machine
 * driving, workflow execution) lives in the use cases built above; none of
 * it belongs here.
 */
@ApiTags('kyc')
@ApiBearerAuth()
@Controller('api/v1/kyc')
export class KycController {
  constructor(
    @Inject('InitiateKycUseCase') private readonly initiateKyc: InitiateKycUseCase,
    @Inject('UploadKycDocumentUseCase') private readonly uploadDocument: UploadKycDocumentUseCase,
    @Inject('GetKycStatusUseCase') private readonly getStatus: GetKycStatusUseCase,
    @Inject('GetKycHistoryUseCase') private readonly getHistory: GetKycHistoryUseCase,
    @Inject('EscalateKycTierUseCase') private readonly escalateTier: EscalateKycTierUseCase,
    @Inject(REQUEST_QUERY) private readonly requests: RequestQueryPort,
    @Inject('RecordManualReviewUseCase') private readonly manualReview: RecordManualReviewUseCase,
    @Inject(ResumeVerificationUseCase)
    private readonly resumeVerification: ResumeVerificationUseCase,
  ) {}

  @Get('requests')
  @Roles('ops_admin', 'compliance_officer', 'system', 'customer')
  @ApiOperation({
    summary:
      'List verification requests, filterable by status, tier and customer. Customer tokens see only their own.',
  })
  @ApiResponse({ status: 200, type: KycRequestPageDto })
  listRequests(@Query() query: ListKycRequestsQueryDto, @CurrentUser() user: JwtPayload) {
    const scope = customerScope(user);
    return this.requests.listRequests(scope ? { ...query, customerId: scope } : query);
  }

  @Post('initiate')
  @Roles('ops_admin', 'system')
  @ApiOperation({ summary: 'Start new KYC verification for a customer' })
  @ApiResponse({ status: 201, type: InitiateKycResponseDto })
  async initiate(
    @Body() body: InitiateKycRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.initiateKyc.execute({
      customerId: body.customerId,
      loanAmountInr: body.loanAmountInr,
      isPep: body.isPep,
      isHighRiskJurisdiction: body.isHighRiskJurisdiction,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Get(':requestId/status')
  @Roles('ops_admin', 'compliance_officer', 'system', 'customer')
  @ApiOperation({ summary: 'Check current verification status and progress' })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 200, type: KycStatusResponseDto })
  async status(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.getStatus.execute(requestId, customerScope(user));
  }

  @Post(':requestId/documents')
  @Roles('ops_admin', 'system', 'customer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upload an identity document (JSON body, file as base64)' })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 201, type: UploadDocumentResponseDto })
  async uploadDoc(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: UploadDocumentRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    // NOTE: multipart file handling (@fastify/multipart registration,
    // streaming large files rather than base64-in-JSON) is Day 6+
    // hardening — this signature accepts base64 for now to keep the use
    // case wiring demonstrable without pulling in the multipart plugin
    // mid-Day-5. Flagging explicitly rather than presenting this as the
    // final production request shape.
    return this.uploadDocument.execute({
      requestId,
      customerId: body.customerId,
      documentType: body.documentType,
      fileBytes: Buffer.from(body.fileBase64, 'base64'),
      scopeToCustomerId: customerScope(user),
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Get('customer/:customerId/history')
  @Roles('ops_admin', 'compliance_officer', 'system')
  @ApiOperation({ summary: 'Complete verification history for a customer' })
  @ApiParam({ name: 'customerId' })
  @ApiResponse({ status: 200, type: KycHistoryDto })
  async history(@Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.getHistory.execute(customerId);
  }

  @Post(':requestId/escalate')
  @Roles('compliance_officer', 'ops_admin')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manual escalation to higher KYC tier' })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 200, type: EscalateTierResponseDto })
  async escalate(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: EscalateTierRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.escalateTier.execute({
      requestId,
      targetTier: body.targetTier,
      reason: body.reason,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Post(':requestId/manual-review')
  @Roles('compliance_officer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Compliance officer decision on a request awaiting manual review (approve or reject, with justification)',
  })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 200, type: ManualReviewResponseDto })
  @ApiResponse({ status: 409, description: 'The request is not awaiting manual review' })
  async recordManualReview(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() body: ManualReviewRequestDto,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.manualReview.execute({
      requestId,
      decision: body.decision,
      justification: body.justification,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }

  @Post(':requestId/retry')
  @Roles('ops_admin', 'compliance_officer', 'system')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Retry a request that is waiting on a vendor outage (or whose verification never started)',
  })
  @ApiParam({ name: 'requestId' })
  @ApiResponse({ status: 200, type: ResumeVerificationResponseDto })
  @ApiResponse({ status: 409, description: 'The request is not waiting to be retried' })
  async retry(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @CurrentUser() user: JwtPayload,
    @CorrelationId() correlationId: string,
  ) {
    return this.resumeVerification.execute({
      requestId,
      actorId: user.sub,
      actorType: user.actorType,
      correlationId,
    });
  }
}
