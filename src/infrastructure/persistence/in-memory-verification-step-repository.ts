// src/infrastructure/persistence/in-memory-verification-step-repository.ts
import {
  VerificationStepRecord,
  VerificationStepRepositoryPort,
} from '../../application/ports/verification-step-repository.port';

export class InMemoryVerificationStepRepository implements VerificationStepRepositoryPort {
  private readonly steps: VerificationStepRecord[] = [];

  async saveMany(steps: VerificationStepRecord[]): Promise<void> {
    this.steps.push(...steps.map((s) => ({ ...s })));
  }

  async findByRequestId(requestId: string): Promise<VerificationStepRecord[]> {
    return this.steps
      .filter((s) => s.requestId === requestId)
      .sort((a, b) => a.stepOrder - b.stepOrder);
  }
}
