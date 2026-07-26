import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
import { VERIFICATION_STEP_REPOSITORY } from '../../infrastructure/persistence/tokens';

@Module({
  controllers: [AuditController],
  exports: [VERIFICATION_STEP_REPOSITORY],
})
export class AuditModule {}
