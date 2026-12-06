// src/api/kyc/verification-auto-retry.service.ts
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuditActorType } from '../../domain/entities/audit-event.entity';
import { VerificationStatus } from '../../domain/value-objects/verification-status.enum';
import { RequestQueryPort } from '../../application/ports/request-query.port';
import { ResumeVerificationUseCase } from '../../application/use-cases/resume-verification.use-case';
import { VENDOR_RETRY_PENDING } from '../../application/workflow-engine/verification-runner';

/**
 * Retries requests stalled on a vendor outage without anyone clicking
 * anything (Scenario B4.1: "no manual intervention required"). Off unless
 * AUTO_RETRY_INTERVAL_SECONDS > 0. Runs in-process on a plain interval:
 * there is exactly one instance per process, ticks never overlap, and a
 * request that is still unretryable simply stays pending for the next tick.
 * A multi-instance deployment would need a distributed lock (or a queue) so
 * instances don't retry the same request at once.
 */
@Injectable()
export class VerificationAutoRetryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VerificationAutoRetryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly intervalSeconds: number,
    private readonly requests: RequestQueryPort,
    private readonly resume: ResumeVerificationUseCase,
  ) {}

  onModuleInit(): void {
    if (this.intervalSeconds <= 0) return;
    this.timer = setInterval(() => void this.tick(), this.intervalSeconds * 1000);
    this.timer.unref(); // never keep the process alive just for retries
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Public so a test (or an operator script) can run one pass deterministically. */
  async tick(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let retried = 0;
    try {
      const page = await this.requests.listRequests({
        page: 1,
        pageSize: 100,
        status: VerificationStatus.VERIFICATION_IN_PROGRESS,
      });
      for (const item of page.items.filter((r) => r.currentStep === VENDOR_RETRY_PENDING)) {
        try {
          await this.resume.execute({
            requestId: item.requestId,
            actorId: 'system:auto-retry',
            actorType: AuditActorType.SCHEDULER,
            correlationId: `auto-retry-${item.requestId}`,
          });
          retried += 1;
        } catch (err) {
          this.logger.warn(`Auto-retry of ${item.requestId} failed: ${(err as Error).name}`);
        }
      }
    } finally {
      this.running = false;
    }
    return retried;
  }
}
