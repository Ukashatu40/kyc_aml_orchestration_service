import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { APP_GUARD } from '@nestjs/core';
import { validateEnv } from './config/env.validation';
import { JwtAuthGuard } from './api/auth/jwt-auth.guard';
import { RolesGuard } from './api/auth/roles.guard';
import { PersistenceModule } from './infrastructure/persistence/persistence.module';
import { SharedInfrastructureModule } from './infrastructure/shared-infrastructure.module';
import { RiskModule } from './api/risk/risk.module';
import { KycModule } from './api/kyc/kyc.module';
import { AmlModule } from './api/aml/aml.module';
import { WebhooksModule } from './api/webhooks/webhooks.module';
import { DataErasureModule } from './api/data-erasure/data-erasure.module';
import { AuditModule } from './api/audit/audit.module';
import { HealthModule } from './api/health/health.module';
import { MonitoringModule } from './infrastructure/monitoring/monitoring.module';
import { CustomersModule } from './api/customers/customers.module';
import { SimulationModule } from './api/simulation/simulation.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env', validate: validateEnv }),
    JwtModule.registerAsync({
      global: true,
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('JWT_SECRET'),
        signOptions: { expiresIn: config.get<string>('JWT_EXPIRES_IN') },
      }),
      inject: [ConfigService],
    }),
    PersistenceModule,
    SharedInfrastructureModule,
    RiskModule,
    KycModule,
    AmlModule,
    WebhooksModule,
    DataErasureModule,
    AuditModule,
    HealthModule,
    MonitoringModule,
    CustomersModule,
    // Demo-only routes exist solely when vendors are simulated.
    ...(process.env.VENDOR_MODE === 'simulated' ? [SimulationModule] : []),
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
