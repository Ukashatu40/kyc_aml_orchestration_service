// src/api/response-models.ts
import { ApiProperty } from '@nestjs/swagger';

/**
 * Response contract models for endpoints whose handlers return plain objects.
 * They exist so the generated OpenAPI document (and the typed client built from
 * it) describes every response; each mirrors what its use case really returns.
 */

const DATE_TIME = { type: String, format: 'date-time' } as const;
const NULLABLE_STRING = { type: String, nullable: true } as const;
const NULLABLE_DATE_TIME = { type: String, format: 'date-time', nullable: true } as const;

export class AuditEventDto {
  @ApiProperty({ format: 'uuid' }) eventId!: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) customerId!: string | null;
  @ApiProperty() eventType!: string;
  @ApiProperty() eventVersion!: number;
  @ApiProperty({ enum: ['SYSTEM', 'USER', 'VENDOR', 'SCHEDULER'] }) actorType!: string;
  @ApiProperty() actorId!: string;
  @ApiProperty() correlationId!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Decrypted event payload. May contain personal data.',
  })
  eventPayload!: Record<string, unknown>;
  @ApiProperty(NULLABLE_STRING) previousEventHash!: string | null;
  @ApiProperty() eventHash!: string;
  @ApiProperty(DATE_TIME) createdAt!: Date;
}

export class AuditTrailPageDto {
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty({ description: 'Total events matching the filters, across all pages' })
  eventCount!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty({ type: [AuditEventDto] }) events!: AuditEventDto[];
}

export class KycHistoryDto {
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty({ type: [AuditEventDto] }) events!: AuditEventDto[];
}

export class ChainVerifyDto {
  @ApiProperty({ description: 'No break detected in the fields the hash covers (see ADR-002)' })
  valid!: boolean;
  @ApiProperty(NULLABLE_STRING) brokenAtEventId!: string | null;
}

export class RbiReportEventDto {
  @ApiProperty() eventId!: string;
  @ApiProperty() eventType!: string;
  @ApiProperty() actorType!: string;
  @ApiProperty() actorId!: string;
  @ApiProperty() correlationId!: string;
  @ApiProperty(DATE_TIME) createdAt!: string;
}

export class RbiReportEntryDto {
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty() eventCount!: number;
  @ApiProperty() chainValid!: boolean;
  @ApiProperty(NULLABLE_STRING) brokenAtEventId!: string | null;
  @ApiProperty({ type: [RbiReportEventDto] }) events!: RbiReportEventDto[];
}

export class RbiReportDto {
  @ApiProperty(DATE_TIME) generatedAt!: string;
  @ApiProperty() customerCount!: number;
  @ApiProperty({ type: [RbiReportEntryDto] }) entries!: RbiReportEntryDto[];
}

export class VerificationStepDto {
  @ApiProperty({ format: 'uuid' }) stepId!: string;
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({
    enum: ['DIGILOCKER', 'CKYC', 'VIDEO_KYC', 'AML_SCREENING', 'BVN', 'NIN'],
    nullable: true,
  })
  vendorType!: string | null;
  @ApiProperty() vendorAdapterVersion!: string;
  @ApiProperty() stepOrder!: number;
  @ApiProperty({ enum: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED', 'SKIPPED', 'TIMED_OUT'] })
  status!: string;
  @ApiProperty(NULLABLE_STRING) vendorReferenceId!: string | null;
  @ApiProperty(NULLABLE_DATE_TIME) startedAt!: Date | null;
  @ApiProperty(NULLABLE_DATE_TIME) completedAt!: Date | null;
  @ApiProperty() retryCount!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Normalised error code for a failed step; staff only',
  })
  errorCode!: string | null;
}

export class ScreeningStartedDto {
  @ApiProperty() screeningId!: string;
  @ApiProperty() isAsync!: boolean;
  @ApiProperty({ description: 'Matches now awaiting disposition in the review queue' })
  matchCount!: number;
}

export class ScreeningResultDto {
  @ApiProperty() vendorReferenceId!: string;
  @ApiProperty() success!: boolean;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'matchCount, matches[], highestRiskScore, highestConfidence, requiresDisposition',
  })
  normalisedData!: Record<string, unknown>;
}

export class DisposeResultDto {
  @ApiProperty({ format: 'uuid' }) matchId!: string;
  @ApiProperty({ enum: ['CLEARED', 'ESCALATED'] }) disposition!: string;
  @ApiProperty() correlationId!: string;
}

export class MonitoringRegisteredDto {
  @ApiProperty() monitoringWebhookId!: string;
}

export class AmlMatchDto {
  @ApiProperty({ format: 'uuid' }) matchId!: string;
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty() matchedName!: string;
  @ApiProperty() matchedList!: string;
  @ApiProperty() matchConfidence!: number;
  @ApiProperty() riskScore!: number;
  @ApiProperty({ enum: ['PENDING', 'CLEARED', 'ESCALATED', 'UNDER_REVIEW'] }) disposition!: string;
  @ApiProperty(NULLABLE_STRING) dispositionBy!: string | null;
  @ApiProperty(NULLABLE_DATE_TIME) dispositionAt!: Date | null;
  @ApiProperty(DATE_TIME) createdAt!: Date;
}

export class AmlMatchPageDto {
  @ApiProperty({ type: [AmlMatchDto] }) items!: AmlMatchDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}

export class BatchClassifiedMatchDto {
  @ApiProperty({ format: 'uuid' }) matchId!: string;
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty({ enum: ['FALSE_POSITIVE', 'AMBIGUOUS', 'TRUE_MATCH'] }) classification!: string;
  @ApiProperty({ enum: ['CLEARED', 'ESCALATED', 'UNDER_REVIEW'] }) disposition!: string;
  @ApiProperty(NULLABLE_STRING) justification!: string | null;
  @ApiProperty(NULLABLE_STRING) strTaskId!: string | null;
}

export class BatchClassifyResultDto {
  @ApiProperty() totalMatches!: number;
  @ApiProperty() falsePositiveCount!: number;
  @ApiProperty() trueMatchCount!: number;
  @ApiProperty() ambiguousCount!: number;
  @ApiProperty({ type: [BatchClassifiedMatchDto] }) results!: BatchClassifiedMatchDto[];
}

const ERASURE_STATUS = [
  'RECEIVED',
  'EVALUATING',
  'PARTIALLY_EXECUTED',
  'SCHEDULED',
  'COMPLETED',
  'REJECTED',
];

export class ErasureLegalHoldDto {
  @ApiProperty({ enum: ['PMLA', 'NIGERIA_AML_ACT', 'ACTIVE_LOAN', 'INVESTIGATION', 'LITIGATION'] })
  holdType!: string;
  @ApiProperty() reason!: string;
  @ApiProperty(NULLABLE_DATE_TIME) expiryDate!: Date | null;
}

export class ErasureRecordDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ format: 'uuid' }) customerId!: string;
  @ApiProperty() requestorId!: string;
  @ApiProperty(DATE_TIME) requestDate!: Date;
  @ApiProperty({ enum: ERASURE_STATUS }) status!: string;
  @ApiProperty({ type: [ErasureLegalHoldDto] }) legalHolds!: ErasureLegalHoldDto[];
  @ApiProperty({ type: [String] }) eligibleDataCategories!: string[];
  @ApiProperty({ type: [String], nullable: true }) anonymisedDataCategories!: string[] | null;
  @ApiProperty(NULLABLE_DATE_TIME) scheduledCompletionDate!: Date | null;
  @ApiProperty(NULLABLE_DATE_TIME) responseSentAt!: Date | null;
  @ApiProperty(NULLABLE_DATE_TIME) completedAt!: Date | null;
}

export class ErasurePageDto {
  @ApiProperty({ type: [ErasureRecordDto] }) items!: ErasureRecordDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}

export class ErasureLodgedDto {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ enum: ['RECEIVED'] }) status!: string;
  @ApiProperty() customerResponse!: string;
}

export class VendorHealthDto {
  @ApiProperty({ enum: ['UP', 'DOWN'] }) status!: string;
  @ApiProperty({ enum: ['CLOSED', 'OPEN', 'HALF_OPEN'] }) circuitBreaker!: string;
  @ApiProperty({ required: false }) latencyMs?: number;
  @ApiProperty({ required: false, description: 'Operator-facing; never show to customers' })
  error?: string;
}

export class HealthReportDto {
  @ApiProperty({ enum: ['HEALTHY', 'DEGRADED', 'UNHEALTHY'] }) status!: string;
  @ApiProperty(DATE_TIME) timestamp!: string;
  @ApiProperty({
    enum: ['simulated', 'placeholder'],
    description:
      "'simulated' = in-process stand-in vendors; 'placeholder' = real transports not built, vendor calls fail",
  })
  vendorMode!: string;
  @ApiProperty({
    type: 'object',
    properties: {
      database: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['UP', 'DOWN'] },
          latencyMs: { type: 'number' },
        },
      },
      vendors: {
        type: 'object',
        additionalProperties: { $ref: '#/components/schemas/VendorHealthDto' },
      },
    },
  })
  dependencies!: Record<string, unknown>;
}

export class ErrorDetailDto {
  @ApiProperty() field!: string;
  @ApiProperty({ required: false }) reason?: string;
}

export class ErrorBodyDto {
  @ApiProperty({
    enum: [
      'VALIDATION_ERROR',
      'AUTHENTICATION_ERROR',
      'AUTHORISATION_ERROR',
      'NOT_FOUND',
      'CONFLICT',
      'RATE_LIMITED',
      'VENDOR_ERROR',
      'VENDOR_UNAVAILABLE',
      'INTERNAL_ERROR',
      'HTTP_ERROR',
    ],
  })
  code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: [ErrorDetailDto], required: false }) details?: ErrorDetailDto[];
  @ApiProperty() correlationId!: string;
  @ApiProperty(DATE_TIME) timestamp!: string;
}

export class ErrorEnvelopeDto {
  @ApiProperty({ type: ErrorBodyDto }) error!: ErrorBodyDto;
}
