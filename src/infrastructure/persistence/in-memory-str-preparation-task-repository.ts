// src/infrastructure/persistence/in-memory-str-preparation-task-repository.ts
import { randomUUID } from 'crypto';
import {
  StrPreparationTask,
  StrPreparationTaskPort,
  StrTaskParams,
} from '../../application/ports/str-preparation-task.port';

export class InMemoryStrPreparationTaskRepository implements StrPreparationTaskPort {
  private readonly tasks: StrPreparationTask[] = [];

  createTask(params: StrTaskParams): Promise<StrPreparationTask> {
    const task: StrPreparationTask = {
      taskId: randomUUID(),
      matchId: params.matchId,
      customerId: params.customerId,
      reportingAuthority: params.reportingAuthority,
      createdAt: new Date(),
      status: 'PENDING_XML_GENERATION',
    };
    this.tasks.push(task);
    return Promise.resolve(task);
  }

  findAll(): StrPreparationTask[] {
    return [...this.tasks];
  }
}
