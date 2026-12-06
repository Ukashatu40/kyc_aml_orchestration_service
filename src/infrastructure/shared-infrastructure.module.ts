// src/infrastructure/shared-infrastructure.module.ts
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InMemoryNotification } from './notification/in-memory-notification';
import { InMemoryTimerRepository } from './persistence/in-memory-timer-repository';
import { RedisWebhookDeduplication } from './vendors/redis-webhook-deduplication';
import { RedisClientProvider } from './vendors/redis-client.provider';
import { TimerService } from '../application/workflow-engine/timer.service';
import { VendorAdapterFactory } from './vendors/vendor-adapter.factory';
import { loadVendorsConfig } from './vendors/vendor-config.loader';
import { VendorClientRegistry } from './vendors/vendor-client-registry.interface';
import { WorkflowConfigProvider } from '../application/use-cases/initiate-kyc.use-case';
import { KycTier } from '../domain/value-objects/kyc-tier.enum';
import { WorkflowConfigYaml } from '../application/workflow-engine/workflow-config.schema';
import { VerificationStrategy } from '../domain/strategies/verification-strategy.interface';
import { MinimumKycStrategy } from '../domain/strategies/minimum-kyc.strategy';
import { FullKycStrategy } from '../domain/strategies/full-kyc.strategy';
import { EddStrategy } from '../domain/strategies/edd.strategy';
import { CbnTieredKycStrategy } from '../domain/strategies/cbn-tiered-kyc.strategy';
import { buildSimulatedVendorClients } from './vendors/simulated/simulated-vendor-clients';
import { SimulationControl } from './vendors/simulated/simulation-control';
import {
  NOTIFICATION_PORT,
  SIMULATION_CONTROL,
  VENDOR_MODE,
  TIMER_SERVICE,
  VENDOR_FACTORY,
  WORKFLOW_CONFIG_PROVIDER,
} from '../api/shared.tokens';
import { WebhookDeduplicationPort } from '../application/ports/webhook-deduplication.port';
import { MetricsRegistry } from './monitoring/metrics.registry';

/**
 * NOTE ON VENDOR CLIENTS: real Digilocker/CKYC/SigniVision/GlobalWatch
 * sandbox HTTP/SOAP clients were never built (see Day 2 status notes —
 * the *Adapter classes are fully complete and tested against mocked
 * clients, but the actual live-sandbox client implementations are Day 2+
 * integration work outside this timeline). This factory wires
 * *placeholder* clients that throw on every call, so the app boots
 * correctly and every code path up to "an adapter method was invoked" is
 * real, but no e2e test can exercise an actual vendor round-trip — only
 * up to the adapter boundary. Flagged explicitly rather than silently
 * stubbing success responses, which would be misleading in a demo.
 */
function buildPlaceholderVendorClients(): VendorClientRegistry {
  const notImplemented = (method: string) => () => {
    throw new Error(
      `${method}: real vendor sandbox client not implemented — see shared-infrastructure.module.ts note`,
    );
  };
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  return {
    digilocker: {
      exchangeAuthCode: notImplemented('digilocker.exchangeAuthCode'),
      refreshAccessToken: notImplemented('digilocker.refreshAccessToken'),
      revokeToken: notImplemented('digilocker.revokeToken'),
      fetchDocument: notImplemented('digilocker.fetchDocument'),
      getConsentStatus: notImplemented('digilocker.getConsentStatus'),
    },
    ckyc: {
      search: notImplemented('ckyc.search'),
      download: notImplemented('ckyc.download'),
      upload: notImplemented('ckyc.upload'),
      uploadBatch: notImplemented('ckyc.uploadBatch'),
    },
    videoKyc: {
      createSession: notImplemented('videoKyc.createSession'),
      fetchRecordingUrl: notImplemented('videoKyc.fetchRecordingUrl'),
    },
    amlScreening: {
      screenRealTime: notImplemented('amlScreening.screenRealTime'),
      screenBatch: notImplemented('amlScreening.screenBatch'),
      registerOngoingMonitoring: notImplemented('amlScreening.registerOngoingMonitoring'),
    },
    bvn: {
      verifyBvn: notImplemented('bvn.verifyBvn'),
    },
    nin: {
      verifyNin: notImplemented('nin.verifyNin'),
    },
  } as unknown as VendorClientRegistry;
}

/**
 * Routes each KycTier to the VerificationStrategy that owns it (Strategy
 * Pattern, Section A3.3) rather than loading YAML by a hardcoded path map
 * directly. Each strategy already caches its own loaded config on first
 * access (see MinimumKycStrategy et al.), so this provider needs no cache
 * of its own — it is a pure Record lookup + delegation.
 */
function buildWorkflowConfigProvider(): WorkflowConfigProvider {
  const strategies: Record<KycTier, VerificationStrategy> = {
    [KycTier.MINIMUM]: new MinimumKycStrategy(),
    [KycTier.FULL]: new FullKycStrategy(),
    [KycTier.EDD]: new EddStrategy(),
    [KycTier.CBN_TIER_1]: new CbnTieredKycStrategy(KycTier.CBN_TIER_1),
    [KycTier.CBN_TIER_2]: new CbnTieredKycStrategy(KycTier.CBN_TIER_2),
    [KycTier.CBN_TIER_3]: new CbnTieredKycStrategy(KycTier.CBN_TIER_3),
  };
  return {
    getConfig(tier: KycTier): WorkflowConfigYaml {
      return strategies[tier].getWorkflowConfig();
    },
  };
}

export type VendorMode = 'simulated' | 'placeholder';

/**
 * VENDOR_MODE=simulated swaps in deterministic in-process vendors so the
 * whole service can be demonstrated end to end. It refuses to start in
 * production unless explicitly allowed, so a simulation can never be
 * mistaken for — or silently stand in for — real vendor integrations.
 */
function resolveVendorMode(config: ConfigService): VendorMode {
  const requested = config.get<string>('VENDOR_MODE') ?? 'placeholder';
  if (requested !== 'simulated') return 'placeholder';
  const isProduction = (config.get<string>('NODE_ENV') ?? process.env.NODE_ENV) === 'production';
  if (isProduction && config.get<string>('ALLOW_SIMULATED_VENDORS') !== 'true') {
    throw new Error(
      'VENDOR_MODE=simulated is refused when NODE_ENV=production unless ALLOW_SIMULATED_VENDORS=true',
    );
  }
  return 'simulated';
}

@Global()
@Module({
  providers: [
    { provide: NOTIFICATION_PORT, useClass: InMemoryNotification },
    { provide: TIMER_SERVICE, useFactory: () => new TimerService(new InMemoryTimerRepository()) },
    { provide: WORKFLOW_CONFIG_PROVIDER, useFactory: buildWorkflowConfigProvider },
    RedisClientProvider,
    { provide: SIMULATION_CONTROL, useFactory: () => new SimulationControl() },
    { provide: VENDOR_MODE, useFactory: resolveVendorMode, inject: [ConfigService] },
    {
      provide: VENDOR_FACTORY,
      //  ADDED: Inject MetricsRegistry directly into the factory method
      useFactory: (
        metrics: MetricsRegistry,
        redis: RedisClientProvider,
        mode: VendorMode,
        control: SimulationControl,
      ) => {
        const config = loadVendorsConfig('config/vendors/vendors.yml');
        const clients =
          mode === 'simulated'
            ? buildSimulatedVendorClients(control)
            : buildPlaceholderVendorClients();
        const dedup: WebhookDeduplicationPort = new RedisWebhookDeduplication(redis.client);
        //  ADDED: Pass metrics through to the factory constructor
        return new VendorAdapterFactory(config, clients, dedup, metrics);
      },
      inject: [MetricsRegistry, RedisClientProvider, VENDOR_MODE, SIMULATION_CONTROL], //  ADDED: Tell NestJS DI to resolve the global registry
    },
  ],
  exports: [
    NOTIFICATION_PORT,
    TIMER_SERVICE,
    WORKFLOW_CONFIG_PROVIDER,
    VENDOR_FACTORY,
    VENDOR_MODE,
    SIMULATION_CONTROL,
  ],
})
export class SharedInfrastructureModule {}
