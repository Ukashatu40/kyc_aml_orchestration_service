// src/infrastructure/vendors/redis-webhook-deduplication.ts
import Redis from 'ioredis';
import { WebhookDeduplicationPort } from '../../application/ports/webhook-deduplication.port';

/** Namespaces every key so this port's entries are trivially identifiable (and flushable) in a shared Redis instance. */
const KEY_PREFIX = 'webhook-dedup:';

/**
 * Production adapter for WebhookDeduplicationPort. Each event ID becomes a
 * Redis key holding a marker value with a TTL — Redis's own expiry handles
 * the "forget after 72h" requirement natively, so there is no equivalent of
 * InMemoryWebhookDeduplication's manual expiry-on-read cleanup to get wrong.
 * `markProcessed` uses SET with EX (not NX): the calling adapters
 * (VideoKycAdapter, AmlScreeningAdapter) always call hasBeenProcessed()
 * first and only reach markProcessed() on a fresh event, so NX's
 * do-not-overwrite semantics would add no correctness benefit here — a
 * plain SET keeps the intent (and the two-argument port signature) simple.
 */
export class RedisWebhookDeduplication implements WebhookDeduplicationPort {
  private readonly client: Redis;

  constructor(client: Redis) {
    this.client = client;
  }

  async hasBeenProcessed(eventId: string): Promise<boolean> {
    const value = await this.client.get(KEY_PREFIX + eventId);
    return value !== null;
  }

  async markProcessed(eventId: string, ttlSeconds: number): Promise<void> {
    await this.client.set(KEY_PREFIX + eventId, '1', 'EX', ttlSeconds);
  }
}
