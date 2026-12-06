// src/application/use-cases/classify-aml-batch.use-case.ts
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import {
  VerificationEvent,
  VerificationStateMachine,
} from '../../domain/state-machine/verification-state-machine';
import { RiskScoringEngine } from '../../domain/risk-scoring/risk-scoring.engine';
import {
  classifyMatch,
  buildFalsePositiveJustification,
  MatchClassification,
} from '../../domain/aml/aml-match-classifier';
import { DomainEventType } from '../../domain/events/domain-event-types';
import { createStateMachineSideEffectHandler } from '../workflow-engine/state-machine-side-effects';
import { CustomerRepositoryPort } from '../ports/customer-repository.port';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { NotificationPort } from '../ports/notification.port';
import {
  REPORTING_AUTHORITY_BY_JURISDICTION,
  StrPreparationTaskPort,
} from '../ports/str-preparation-task.port';
import { Jurisdiction } from '../../domain/value-objects/jurisdiction.enum';
import { AmlMatchRepositoryPort } from './dispose-aml-alert.use-case';

export interface AmlBatchMatchInput {
  matchId: string;
  customerId: string;
  matchedName: string;
  matchedList: string;
  matchConfidencePercent: number;
}

export interface ClassifyAmlBatchCommand {
  matches: AmlBatchMatchInput[];
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

export interface ClassifiedMatchResult {
  matchId: string;
  customerId: string;
  classification: MatchClassification;
  disposition: 'CLEARED' | 'ESCALATED' | 'UNDER_REVIEW';
  justification: string | null;
  strTaskId: string | null;
}

export interface ClassifyAmlBatchResult {
  totalMatches: number;
  falsePositiveCount: number;
  trueMatchCount: number;
  ambiguousCount: number;
  results: ClassifiedMatchResult[];
}

const RISK_DELTA_BY_CLASSIFICATION: Record<MatchClassification, number> = {
  FALSE_POSITIVE: 0,
  AMBIGUOUS: 10,
  TRUE_MATCH: 40,
};

/**
 * Implements Scenario B4.2's batch cascade: automatic classification of
 * false positives with system-generated justification, immediate account
 * freeze + STR task creation + compliance alert for true matches, and
 * routing to a manual review queue for ambiguous matches — reproducing
 * all four of the scenario's lettered sub-requirements (a)-(d). STR XML
 * generation itself is explicitly out of scope — see StrPreparationTaskPort's
 * docstring and the README's Known Limitations.
 */
export class ClassifyAmlBatchUseCase {
  constructor(
    private readonly customerRepository: CustomerRepositoryPort,
    private readonly amlMatchRepository: AmlMatchRepositoryPort,
    private readonly auditTrail: AuditTrailPort,
    private readonly notifications: NotificationPort,
    private readonly strTaskPort: StrPreparationTaskPort,
    private readonly riskEngine: RiskScoringEngine = new RiskScoringEngine(),
  ) {}

  async execute(command: ClassifyAmlBatchCommand): Promise<ClassifyAmlBatchResult> {
    const results: ClassifiedMatchResult[] = [];

    for (const match of command.matches) {
      const classification = classifyMatch(match.matchConfidencePercent);
      const result = await this.processMatch(match, classification, command);
      results.push(result);
    }

    return {
      totalMatches: results.length,
      falsePositiveCount: results.filter((r) => r.classification === 'FALSE_POSITIVE').length,
      trueMatchCount: results.filter((r) => r.classification === 'TRUE_MATCH').length,
      ambiguousCount: results.filter((r) => r.classification === 'AMBIGUOUS').length,
      results,
    };
  }

  private async processMatch(
    match: AmlBatchMatchInput,
    classification: MatchClassification,
    command: ClassifyAmlBatchCommand,
  ): Promise<ClassifiedMatchResult> {
    const actorFields = {
      actorId: command.actorId,
      actorType: command.actorType,
      correlationId: command.correlationId,
    };

    // Persist the match before acting on it so every classified match —
    // including the ambiguous ones awaiting a human — is visible in the
    // review queue and can be looked up when it is later disposed.
    await this.amlMatchRepository.recordMatch({
      matchId: match.matchId,
      customerId: match.customerId,
      screeningKey: `batch:${command.correlationId}`,
      matchedName: match.matchedName,
      matchedList: match.matchedList,
      matchConfidence: match.matchConfidencePercent,
      riskScore: Math.round(match.matchConfidencePercent),
      matchedAttributes: {},
      disposition: classification === 'AMBIGUOUS' ? 'UNDER_REVIEW' : 'PENDING',
    });

    if (classification === 'FALSE_POSITIVE') {
      const justification = buildFalsePositiveJustification(match.matchConfidencePercent);
      await this.amlMatchRepository.saveDisposition({
        matchId: match.matchId,
        disposition: 'CLEARED',
        dispositionBy: command.actorId,
        justification,
        dispositionAt: new Date(),
      });
      await this.auditTrail.recordEvent({
        customerId: match.customerId,
        eventType: DomainEventType.AML_ALERT_CLEARED,
        ...actorFields,
        eventPayload: {
          matchId: match.matchId,
          matchConfidencePercent: match.matchConfidencePercent,
          justification,
        },
      });
      await this.applyRiskDelta(match.customerId, classification, command);
      return {
        matchId: match.matchId,
        customerId: match.customerId,
        classification,
        disposition: 'CLEARED',
        justification,
        strTaskId: null,
      };
    }

    if (classification === 'TRUE_MATCH') {
      await this.freezeAccount(match.customerId, command);

      // A match referencing a customer not in this repository falls back to
      // India's FIU-IND, matching this use case's pre-Nigeria behaviour.
      const customer = await this.customerRepository.findById(match.customerId);
      const jurisdiction = customer?.jurisdiction ?? Jurisdiction.INDIA;

      const task = await this.strTaskPort.createTask({
        matchId: match.matchId,
        customerId: match.customerId,
        matchedName: match.matchedName,
        matchConfidence: match.matchConfidencePercent,
        matchedList: match.matchedList,
        reportingAuthority: REPORTING_AUTHORITY_BY_JURISDICTION[jurisdiction],
      });
      await this.auditTrail.recordEvent({
        customerId: match.customerId,
        eventType: DomainEventType.STR_PREPARATION_TASK_CREATED,
        ...actorFields,
        eventPayload: { matchId: match.matchId, taskId: task.taskId },
      });

      await this.notifications.send({
        customerId: match.customerId,
        channel: 'IN_APP',
        templateId: 'aml-true-match-escalation',
        data: {
          matchId: match.matchId,
          matchedName: match.matchedName,
          confidence: match.matchConfidencePercent,
          recipient: 'MLRO',
        },
      });

      const justification = `Match confidence ${match.matchConfidencePercent}% exceeds threshold; escalated for immediate compliance review and account freeze.`;
      await this.amlMatchRepository.saveDisposition({
        matchId: match.matchId,
        disposition: 'ESCALATED',
        dispositionBy: command.actorId,
        justification,
        dispositionAt: new Date(),
      });
      await this.auditTrail.recordEvent({
        customerId: match.customerId,
        eventType: DomainEventType.AML_ALERT_ESCALATED,
        ...actorFields,
        eventPayload: {
          matchId: match.matchId,
          matchConfidencePercent: match.matchConfidencePercent,
          justification,
        },
      });

      await this.applyRiskDelta(match.customerId, classification, command);
      return {
        matchId: match.matchId,
        customerId: match.customerId,
        classification,
        disposition: 'ESCALATED',
        justification,
        strTaskId: task.taskId,
      };
    }

    // AMBIGUOUS — routed to manual review queue, no automatic disposition made
    await this.auditTrail.recordEvent({
      customerId: match.customerId,
      eventType: DomainEventType.AML_ALERT_UNDER_REVIEW,
      ...actorFields,
      eventPayload: {
        matchId: match.matchId,
        matchConfidencePercent: match.matchConfidencePercent,
      },
    });
    await this.applyRiskDelta(match.customerId, classification, command);
    return {
      matchId: match.matchId,
      customerId: match.customerId,
      classification,
      disposition: 'UNDER_REVIEW',
      justification: null,
      strTaskId: null,
    };
  }

  private async freezeAccount(customerId: string, command: ClassifyAmlBatchCommand): Promise<void> {
    const customer = await this.customerRepository.findById(customerId);
    if (!customer) return; // match references a customer not in this repository — nothing to freeze

    const sideEffectHandler = createStateMachineSideEffectHandler(
      this.auditTrail,
      this.notifications,
      {
        customerId,
        actorId: command.actorId,
        actorType: command.actorType,
        correlationId: command.correlationId,
      },
    );
    const stateMachine = new VerificationStateMachine(customer.kycStatus, sideEffectHandler);
    await stateMachine.apply(VerificationEvent.COMPLIANCE_FREEZE, {
      hasLegalOrRegulatoryOrder: true,
    });
    customer.transitionStatus(stateMachine.getCurrentState());
    await this.customerRepository.save(customer);
  }

  private async applyRiskDelta(
    customerId: string,
    classification: MatchClassification,
    command: ClassifyAmlBatchCommand,
  ): Promise<void> {
    const points = RISK_DELTA_BY_CLASSIFICATION[classification];
    if (points === 0) return; // no-op for false positives, avoid a pointless write + audit event

    const customer = await this.customerRepository.findById(customerId);
    if (!customer) return;

    const { score } = this.riskEngine.applyDeltas(
      customer.riskScore,
      customer.toProps().riskFactors,
      [{ reason: `AML screening classification: ${classification}`, points }],
    );
    customer.updateRiskScore(score, customer.toProps().riskFactors);
    await this.customerRepository.save(customer);

    await this.auditTrail.recordEvent({
      customerId,
      eventType: DomainEventType.RISK_SCORE_CALCULATED,
      actorType: command.actorType,
      actorId: command.actorId,
      correlationId: command.correlationId,
      eventPayload: {
        trigger: 'aml_batch_classification',
        classification,
        pointsApplied: points,
        newScore: score.getValue(),
      },
    });
  }
}
