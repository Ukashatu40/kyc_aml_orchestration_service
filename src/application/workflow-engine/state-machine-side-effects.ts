import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { AuditTrailPort } from '../ports/audit-trail.port';
import { NotificationPort } from '../ports/notification.port';
import {
  SideEffectHandler,
  SideEffectParams,
} from '../../domain/state-machine/verification-state-machine';
import { resolveDomainEventType } from '../../domain/events/domain-event-types';
import { MetricsRegistry } from '../../infrastructure/monitoring/metrics.registry';

export interface SideEffectActorContext {
  customerId: string;
  actorId: string;
  actorType: AuditActorType;
  correlationId: string;
}

/**
 * Every state transition writes an audit event (event type = the
 * transition's target state change, e.g. "StateTransition:INITIATED"),
 * and select transitions additionally trigger a customer notification —
 * matching the TRANSITIONS table's sideEffect column from Day 3
 * (AUDIT_EVENT_AND_START_WORKFLOW, NOTIFY_CUSTOMER, etc.), now given real
 * implementations instead of symbolic strings.
 */
export function createStateMachineSideEffectHandler(
  auditTrail: AuditTrailPort,
  notifications: NotificationPort,
  actor: SideEffectActorContext,
  metrics?: MetricsRegistry, // optional — existing test call sites without metrics keep working unchanged
): SideEffectHandler {
  return async (params: SideEffectParams) => {
    const eventType = resolveDomainEventType(params.event, params.toState);

    await auditTrail.recordEvent({
      customerId: actor.customerId,
      eventType,
      actorType: actor.actorType,
      actorId: actor.actorId,
      correlationId: actor.correlationId,
      eventPayload: { event: params.event, fromState: params.fromState, toState: params.toState },
    });

    metrics?.kycStatusTransitionsTotal.inc({
      from_state: params.fromState,
      to_state: params.toState,
    });
    metrics?.auditEventsTotal.inc({ event_type: eventType, actor_type: actor.actorType });

    const notifyingEvents = new Set([
      'docs.requested',
      'timer.48h',
      'callback.rcvd',
      'all.passed',
      'step.failed',
      'manual.approved',
      'manual.rejected',
    ]);
    if (notifyingEvents.has(params.event)) {
      await notifications.send({
        customerId: actor.customerId,
        channel: 'IN_APP',
        templateId: `kyc-status-${params.toState.toLowerCase()}`,
        data: { requestId: actor.correlationId },
      });
    }
  };
}
