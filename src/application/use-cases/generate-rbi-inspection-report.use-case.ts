// src/application/use-cases/generate-rbi-inspection-report.use-case.ts
import { AuditEvent } from '../../domain/entities/audit-event.entity';

export interface RbiInspectionReportEntry {
  customerId: string;
  eventCount: number;
  chainValid: boolean;
  brokenAtEventId: string | null;
  events: Array<{
    eventId: string;
    eventType: string;
    actorType: string;
    actorId: string;
    correlationId: string;
    createdAt: string;
  }>;
}

export interface RbiInspectionReport {
  generatedAt: string;
  customerCount: number;
  entries: RbiInspectionReportEntry[];
}

/** Minimal shape this use case needs — matches PrismaAuditEventRepository's actual public surface without depending on its concrete class. */
export interface AuditQueryPort {
  findByCustomer(customerId: string): Promise<AuditEvent[]>;
  verifyChainIntegrity(
    customerId: string,
  ): Promise<{ valid: boolean; brokenAtEventId: string | null }>;
}

/**
 * Produces the complete per-customer audit report Scenario B4.5 describes:
 * every event, chronologically, plus hash chain verification, for each
 * requested customer. Per the spec's 2-hour / 50-customer SLA (2.4
 * min/customer), this use case itself does no artificial throttling —
 * the performance budget is a database/index concern (see
 * idx_audit_events_customer_trail), not something to slow down here.
 */
export class GenerateRbiInspectionReportUseCase {
  constructor(private readonly auditQuery: AuditQueryPort) {}

  async execute(customerIds: string[]): Promise<RbiInspectionReport> {
    const entries: RbiInspectionReportEntry[] = [];

    for (const customerId of customerIds) {
      const [events, chainResult] = await Promise.all([
        this.auditQuery.findByCustomer(customerId),
        this.auditQuery.verifyChainIntegrity(customerId),
      ]);

      entries.push({
        customerId,
        eventCount: events.length,
        chainValid: chainResult.valid,
        brokenAtEventId: chainResult.brokenAtEventId,
        events: events.map((e) => {
          const props = e.toProps();
          return {
            eventId: props.eventId,
            eventType: props.eventType,
            actorType: props.actorType,
            actorId: props.actorId,
            correlationId: props.correlationId,
            createdAt: props.createdAt.toISOString(),
          };
        }),
      });
    }

    return {
      generatedAt: new Date().toISOString(),
      customerCount: customerIds.length,
      entries,
    };
  }
}
