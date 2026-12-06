// src/infrastructure/vendors/redis-client.provider.ts
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Owns the single shared ioredis connection's lifecycle. A raw `new Redis(...)`
 * built inline inside a useFactory has no hook into Nest's module-destroy
 * phase, so `app.close()` (every e2e/integration test's afterAll, and any
 * graceful production shutdown) never closes the socket — the open handle
 * then keeps the Node process alive indefinitely after all tests have
 * already passed. Making this its own injectable class gives Nest a
 * OnModuleDestroy hook to call automatically on app.close(), independent of
 * whether enableShutdownHooks() is used for OS signals.
 */
@Injectable()
export class RedisClientProvider implements OnModuleDestroy {
  readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis({
      host: config.get<string>('REDIS_HOST'),
      port: config.get<number>('REDIS_PORT'),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }
}
