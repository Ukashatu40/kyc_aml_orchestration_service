import { Module } from '@nestjs/common';
import { AuditController } from './audit.controller';
// import { VERIFICATION_STEP_REPOSITORY } from '../../infrastructure/persistence/tokens';
// import { PersistenceModule } from '../../infrastructure/persistence/persistence.module';

@Module({
  // imports: [PersistenceModule],
  controllers: [AuditController],
  // exports: [VERIFICATION_STEP_REPOSITORY],
})
export class AuditModule {}
