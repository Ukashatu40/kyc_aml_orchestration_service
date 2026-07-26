// src/api/health/health.module.ts
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { GetSystemHealthUseCase } from '../../application/use-cases/get-system-health.use-case';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { VendorAdapterFactory } from '../../infrastructure/vendors/vendor-adapter.factory';
import { VENDOR_FACTORY } from '../shared.tokens';

@Module({
  controllers: [HealthController],
  providers: [
    {
      provide: 'GetSystemHealthUseCase',
      useFactory: (prisma: PrismaService, vendorFactory: VendorAdapterFactory) =>
        new GetSystemHealthUseCase(prisma, vendorFactory),
      inject: [PrismaService, VENDOR_FACTORY],
    },
  ],
})
export class HealthModule {}
