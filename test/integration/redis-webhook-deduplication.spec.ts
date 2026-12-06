import Redis from 'ioredis';
import { randomUUID } from 'crypto';
import { RedisWebhookDeduplication } from '../../src/infrastructure/vendors/redis-webhook-deduplication';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

describe('RedisWebhookDeduplication (integration)', () => {
  let client: Redis;
  let dedup: RedisWebhookDeduplication;

  beforeAll(() => {
    client = new Redis({
      host: process.env.REDIS_HOST ?? 'localhost',
      port: Number(process.env.REDIS_PORT ?? 6379),
    });
    dedup = new RedisWebhookDeduplication(client);
  });

  afterAll(async () => {
    await client.quit();
  });

  it('reports an unseen event ID as not yet processed', async () => {
    const eventId = randomUUID();
    expect(await dedup.hasBeenProcessed(eventId)).toBe(false);
  });

  it('reports an event ID as processed once marked', async () => {
    const eventId = randomUUID();
    await dedup.markProcessed(eventId, 60);
    expect(await dedup.hasBeenProcessed(eventId)).toBe(true);
  });

  it('allows reprocessing once the TTL has expired', async () => {
    const eventId = randomUUID();
    await dedup.markProcessed(eventId, 1);
    expect(await dedup.hasBeenProcessed(eventId)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(await dedup.hasBeenProcessed(eventId)).toBe(false);
  });

  it('keeps distinct event IDs independent of one another', async () => {
    const eventIdA = randomUUID();
    const eventIdB = randomUUID();
    await dedup.markProcessed(eventIdA, 60);
    expect(await dedup.hasBeenProcessed(eventIdA)).toBe(true);
    expect(await dedup.hasBeenProcessed(eventIdB)).toBe(false);
  });
});
