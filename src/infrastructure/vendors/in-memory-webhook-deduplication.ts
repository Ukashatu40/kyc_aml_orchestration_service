// src/infrastructure/vendors/in-memory-webhook-deduplication.ts
import { WebhookDeduplicationPort } from '../../application/ports/webhook-deduplication.port';

/** Test/dev fake. Production adapter is Redis-backed (Day 3). */
export class InMemoryWebhookDeduplication implements WebhookDeduplicationPort {
  private readonly seen = new Map<string, number>(); // eventId -> expiryTimestampMs

  hasBeenProcessed(eventId: string): Promise<boolean> {
    const expiry = this.seen.get(eventId);
    if (expiry === undefined) return Promise.resolve(false);
    if (Date.now() > expiry) {
      this.seen.delete(eventId);
      return Promise.resolve(false);
    }
    return Promise.resolve(true);
  }

  markProcessed(eventId: string, ttlSeconds: number): Promise<void> {
    this.seen.set(eventId, Date.now() + ttlSeconds * 1000);
    return Promise.resolve();
  }
}
